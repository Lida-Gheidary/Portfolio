const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup({ touch = false, hash = '' } = {}) {
  let selectingText = false;
  let resizeObserverCallback;
  const hashListeners = [];
  const status = { textContent: '' };
  const controlGroup = { hidden: true };
  const styleProperties = {};
  const classes = () => {
    const values = new Set();
    return {
      add: value => values.add(value),
      toggle: (value, enabled) => enabled ? values.add(value) : values.delete(value),
      contains: value => values.has(value),
    };
  };
  const cards = ['intro', 'background', 'contribution'].map((name, i) => {
    const attributes = {};
    const linkAttributes = {};
    const title = { setAttribute: (key, value) => { attributes[key] = value; } };
    const text = { tabIndex: 0 };
    const link = {
      setAttribute: (key, value) => { linkAttributes[key] = value; },
      removeAttribute: key => { delete linkAttributes[key]; },
    };
    return {
      id: 'about-' + name,
      offsetHeight: i === 0 ? 360 : 430,
      dataset: { position: ['front', 'left', 'right'][i] },
      classList: classes(), attributes, linkAttributes, text,
      events: {},
      addEventListener(event, callback) { this.events[event] = callback; },
      querySelector: selector => selector === 'h2' ? { textContent: name } : selector === '.about-card-select' ? title : text,
      querySelectorAll: selector => selector === 'a' && i === 0 ? [link] : [],
      matches: () => false,
    };
  });
  const controls = cards.map(card => ({
    dataset: { aboutTarget: card.id }, attributes: {}, events: {},
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(event, callback) { this.events[event] = callback; },
  }));
  const desk = {
    classList: classes(), querySelectorAll: () => cards,
    style: {
      getPropertyValue: key => styleProperties[key],
      setProperty: (key, value) => { styleProperties[key] = value; },
    },
  };
  const window = {
    location: { hash },
    addEventListener: (event, callback) => { if (event === 'hashchange') hashListeners.push(callback); },
    getSelection: () => ({ isCollapsed: !selectingText }),
    matchMedia: () => ({ matches: touch }),
    ResizeObserver: function(callback) {
      resizeObserverCallback = callback;
      this.observe = () => {};
    },
  };
  const document = {
    querySelector: selector => selector === '.about-desk' ? desk : selector === '[data-about-card-status]' ? status : selector === '.about-card-controls' ? controlGroup : null,
    querySelectorAll: selector => selector === '[data-about-target]' ? controls : [],
    getElementById: id => cards.find(card => card.id === id) || null,
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'about.js'), 'utf8'), { document, window });
  return {
    cards, status, desk, controls, controlGroup,
    selectControl: index => controls[index].events.click(),
    height: () => styleProperties['--active-card-height'],
    resizeCard: (index, height) => { cards[index].offsetHeight = height; resizeObserverCallback(); },
    positions: () => cards.map(card => card.dataset.position),
    selectText: value => { selectingText = value; },
    click: (index, options = {}) => {
      let prevented = false;
      cards[index].events.click({
        defaultPrevented: false, detail: options.keyboard ? 0 : 1,
        target: { closest: () => options.link || null },
        preventDefault: () => { prevented = true; },
      });
      return prevented;
    },
    hash: value => { window.location.hash = value; hashListeners.forEach(callback => callback()); },
  };
}

test('introduction starts in front and only its links and text region take keyboard focus', () => {
  const page = setup();
  assert.deepEqual(page.positions(), ['front', 'left', 'right']);
  assert.ok(page.desk.classList.contains('is-interactive'));
  assert.deepEqual(page.cards.map(card => card.attributes['aria-pressed']), ['true', 'false', 'false']);
  assert.deepEqual(page.cards.map(card => card.text.tabIndex), [0, -1, -1]);
});

test('side selections exchange positions, and the previous front card can be selected again', () => {
  const page = setup();
  page.click(1);
  assert.deepEqual(page.positions(), ['left', 'front', 'right']);
  assert.equal(page.cards[0].linkAttributes.tabindex, '-1');
  page.click(2, { keyboard: true });
  assert.deepEqual(page.positions(), ['left', 'right', 'front']);
  assert.equal(page.status.textContent, 'contribution is now in front.');
  assert.equal(page.click(0, { link: true }), true);
  assert.deepEqual(page.positions(), ['front', 'right', 'left']);
  assert.equal(page.cards[0].linkAttributes.tabindex, undefined);
  assert.equal(page.click(0, { link: true }), false);
  assert.deepEqual(page.cards.map(card => card.attributes['aria-pressed']), ['true', 'false', 'false']);
});

test('touch reveals only the touched card colour without colouring the default state', () => {
  const page = setup({ touch: true });
  assert.ok(page.cards.every(card => !card.classList.contains('is-touched')));
  page.click(0);
  assert.ok(page.cards[0].classList.contains('is-touched'));
  page.click(2);
  assert.ok(page.cards[2].classList.contains('is-touched'));
  assert.equal(page.cards[0].classList.contains('is-touched'), false);
});

test('text selection does not rotate cards or prevent copying', () => {
  const page = setup();
  page.selectText(true);
  assert.equal(page.click(1), false);
  assert.deepEqual(page.positions(), ['front', 'left', 'right']);
});

test('direct card links select the card without interfering with other section hashes', () => {
  const page = setup({ hash: '#about-contribution' });
  assert.deepEqual(page.positions(), ['right', 'left', 'front']);
  page.hash('#about-background');
  assert.deepEqual(page.positions(), ['right', 'front', 'left']);
  page.hash('#certificates');
  page.hash('#%broken');
  assert.deepEqual(page.positions(), ['right', 'front', 'left']);
});

test('mobile selectors choose the front card and keep the deck height matched to its content', () => {
  const page = setup({ touch: true });
  assert.equal(page.controlGroup.hidden, false);
  assert.equal(page.height(), '360px');
  page.selectControl(1);
  assert.deepEqual(page.positions(), ['left', 'front', 'right']);
  assert.deepEqual(page.controls.map(control => control.attributes['aria-pressed']), ['false', 'true', 'false']);
  assert.equal(page.height(), '430px');
  page.resizeCard(1, 612);
  assert.equal(page.height(), '612px');
  page.resizeCard(2, 700);
  assert.equal(page.height(), '612px');
  page.selectControl(2);
  assert.equal(page.height(), '700px');
  assert.ok(page.cards[2].classList.contains('is-touched'));
});
