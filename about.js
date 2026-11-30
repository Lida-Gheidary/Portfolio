/* Local logo paths are used first. Display-only trimming removes padding
   around local logos; the original image files are never rewritten. */
(() => {
  const completed = new WeakSet();
  const sourceCache = new Map();
  const logoSelector = '.education-logo img, .issuer-logo img, .skill-logo img';

  function trimOuterSpace(image) {
    const scale = Math.min(1, 960 / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    let left = width, top = height, right = -1, bottom = -1;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const empty = pixels[index + 3] <= 8 || (
          pixels[index] >= 245 && pixels[index + 1] >= 245 && pixels[index + 2] >= 245
        );
        if (!empty) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    }

    if (right < left || bottom < top) return null;
    const edge = Math.max(2, Math.round(Math.max(right - left, bottom - top) * 0.015));
    left = Math.max(0, left - edge);
    top = Math.max(0, top - edge);
    right = Math.min(width - 1, right + edge);
    bottom = Math.min(height - 1, bottom + edge);
    const cropWidth = right - left + 1;
    const cropHeight = bottom - top + 1;
    if (cropWidth >= width * 0.97 && cropHeight >= height * 0.97) return null;

    const crop = document.createElement('canvas');
    crop.width = cropWidth;
    crop.height = cropHeight;
    const cropContext = crop.getContext('2d');
    if (!cropContext) return null;
    cropContext.drawImage(canvas, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
    return crop.toDataURL('image/png');
  }

  function presentLogo(image) {
    if (!image.naturalWidth || completed.has(image)) return;
    const source = image.currentSrc || image.src;
    const local = !source.startsWith('data:') &&
      new URL(source, location.href).origin === location.origin;
    if (!local || image.hasAttribute('data-no-trim')) return;

    try {
      if (!sourceCache.has(source)) sourceCache.set(source, trimOuterSpace(image));
      const trimmed = sourceCache.get(source);
      completed.add(image);
      if (trimmed) {
        image.dataset.originalLogoSrc = image.getAttribute('src');
        image.src = trimmed;
      }
    } catch {
      // A logo that cannot be inspected still fits the shared CSS box.
      completed.add(image);
    }
  }

  function handleImageError(image) {
    const remote = image.dataset.remoteSrc;
    if (remote && !image.dataset.remoteTried) {
      image.dataset.remoteTried = 'true';
      image.src = remote;
    } else {
      image.hidden = true;
    }
  }

  document.querySelectorAll(logoSelector).forEach(image => {
    image.addEventListener('error', () => handleImageError(image));
    image.addEventListener('load', () => presentLogo(image));
    if (image.complete) {
      if (image.naturalWidth) presentLogo(image);
      else handleImageError(image);
    }
  });

  const portrait = document.querySelector('.about-portrait img');
  if (portrait) {
    const hideMissingPortrait = () => {
      portrait.parentElement.hidden = true;
      portrait.closest('.about-screen-content')?.classList.add('no-portrait');
    };
    portrait.addEventListener('error', hideMissingPortrait);
    if (portrait.complete && !portrait.naturalWidth) hideMissingPortrait();
  }
})();

/* Selecting a side card exchanges its position with the current front card. */
(() => {
  const desk = document.querySelector('.about-desk');
  if (!desk) return;
  const cards = [...desk.querySelectorAll('[data-about-card]')];
  if (cards.length !== 3) return;
  const status = document.querySelector('[data-about-card-status]');
  const controls = [...document.querySelectorAll('[data-about-target]')];

  function updateHeight() {
    const front = cards.find(card => card.dataset.position === 'front');
    const height = Math.ceil(front.offsetHeight);
    if (height > 0 && desk.style.getPropertyValue('--active-card-height') !== `${height}px`) {
      desk.style.setProperty('--active-card-height', `${height}px`);
    }
  }

  function updateControls() {
    cards.forEach(card => {
      const isFront = card.dataset.position === 'front';
      card.querySelector('.about-card-select').setAttribute('aria-pressed', String(isFront));
      // The front card can be scrolled by keyboard; covered links cannot take focus.
      card.querySelector('.about-card-text').tabIndex = isFront ? 0 : -1;
      card.querySelectorAll('a').forEach(link => {
        if (isFront) link.removeAttribute('tabindex');
        else link.setAttribute('tabindex', '-1');
      });
    });
    controls.forEach(control => {
      const card = cards.find(item => item.id === control.dataset.aboutTarget);
      control.setAttribute('aria-pressed', String(card?.dataset.position === 'front'));
    });
  }

  function bringForward(card, announce = true) {
    if (card.dataset.position === 'front') return;
    const previous = cards.find(item => item.dataset.position === 'front');
    previous.dataset.position = card.dataset.position;
    card.dataset.position = 'front';
    updateControls();
    updateHeight();
    if (announce && status) {
      status.textContent = `${card.querySelector('h2').textContent.trim()} is now in front.`;
    }
  }

  cards.forEach(card => {
    card.addEventListener('click', event => {
      if (event.defaultPrevented) return;
      // Reading or selecting text in a card should not rearrange the deck.
      if (window.getSelection?.()?.isCollapsed === false) return;
      if (window.matchMedia?.('(hover: none)')?.matches) {
        cards.forEach(item => item.classList.toggle('is-touched', item === card));
      }
      if (card.dataset.position === 'front') return;
      if (event.target.closest('a')) event.preventDefault();
      bringForward(card);
    });
  });

  controls.forEach(control => {
    const card = cards.find(item => item.id === control.dataset.aboutTarget);
    if (!card) return;
    control.addEventListener('click', () => {
      if (window.matchMedia?.('(hover: none)')?.matches) {
        cards.forEach(item => item.classList.toggle('is-touched', item === card));
      }
      bringForward(card);
    });
  });

  function openLinkedCard() {
    let id;
    try { id = decodeURIComponent(window.location.hash.slice(1)); }
    catch { return; }
    const card = cards.find(item => item.id === id);
    if (card) bringForward(card, false);
  }
  updateControls();
  desk.classList.add('is-interactive');
  const controlGroup = document.querySelector('.about-card-controls');
  if (controlGroup) controlGroup.hidden = false;
  window.addEventListener('hashchange', openLinkedCard);
  openLinkedCard();
  updateHeight();
  // Mobile cards grow with their copy, avoiding nested scrolling or clipped text.
  if (window.ResizeObserver) {
    const observer = new window.ResizeObserver(updateHeight);
    cards.forEach(card => observer.observe(card));
  } else {
    window.addEventListener('resize', updateHeight);
  }
  document.fonts?.ready.then(updateHeight);
})();

/* Course screenshots appear only after their image files load successfully. */
(() => {
  document.querySelectorAll('.course-screenshot').forEach((link) => {
    const image = link.querySelector('img');
    if (!image) return;

    const updateScreenshot = () => {
      link.hidden = !image.complete || image.naturalWidth === 0;
    };

    image.addEventListener('load', updateScreenshot);
    image.addEventListener('error', updateScreenshot);
    updateScreenshot();
  });
})();

/* Direct URLs, including #certificates, open sections without visible icons. */
(() => {
  document.querySelectorAll('details.chapter[id]').forEach((chapter) => {
    const summary = chapter.querySelector('summary');
    if (!summary) return;

    summary.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.target.closest('a') || chapter.open) {
        return;
      }

      history.replaceState(history.state, '', `#${encodeURIComponent(chapter.id)}`);
    });
  });

  function openLinkedChapter() {
    let id;

    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return;
    }

    if (!id) return;

    const chapter = document.getElementById(id);
    if (!chapter || !chapter.matches('details.chapter')) return;

    chapter.open = true;
    chapter.querySelector('summary').focus({ preventScroll: true });
    window.requestAnimationFrame(() => {
      chapter.scrollIntoView({ block: 'start' });
    });
  }

  window.addEventListener('hashchange', openLinkedChapter);
  openLinkedChapter();
})();
