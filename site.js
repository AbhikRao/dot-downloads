// The site's motion. Every page reads and works without it, and nothing moves with reduced motion.
(() => {
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (s, from = document) => from.querySelector(s);
  const $$ = (s, from = document) => [...from.querySelectorAll(s)];
  root.classList.add('js');

  // Which computer this is, to point at the right download. An iPad says it is a Mac, but has touch.
  const ua = navigator.userAgent;
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const os = touchMac || /iPhone|iPad|Android/.test(ua) ? '' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : '';
  if (os) root.dataset.os = os;

  // "Send to a friend": the share sheet where there is one, else the link is copied.
  $$('[data-share]').forEach(button => {
    const said = button.parentElement.querySelector('[role=status]');
    button.hidden = false;
    button.addEventListener('click', async () => {
      const data = { title: button.dataset.title, text: button.dataset.text, url: button.dataset.share };
      if (navigator.share) {
        try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(data.url); said.textContent = 'Link copied.'; }
      catch { said.textContent = 'Copy this address: ' + data.url; }
    });
  });

  $$('[data-copy]').forEach(button => {
    button.hidden = false;
    button.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent); button.textContent = 'Copied'; }
      catch { button.textContent = 'Select it to copy'; }
    });
  });

  // The menu closes when a link in it is used, or with Escape.
  const menu = $('.menu');
  if (menu) {
    menu.addEventListener('click', e => { if (e.target.closest('a')) menu.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; $('summary', menu).focus(); } });
  }

  // Things rise into place as they are scrolled to. Only what starts below the screen is ever hidden.
  if (!still.matches && 'IntersectionObserver' in window) {
    const seen = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.remove('wait'); seen.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach(el => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('wait'); seen.observe(el); } });
    still.addEventListener('change', () => { if (still.matches) $$('.wait').forEach(el => el.classList.remove('wait')); });
  }

  // "It works where your things are": the words in the middle of the screen say which picture shows (wide screens).
  const story = $('[data-story]');
  if (story && 'IntersectionObserver' in window) {
    const words = $$('.words', story), shots = $$('.shot', story);
    const middle = new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      const at = words.indexOf(e.target);
      [words, shots].forEach(list => list.forEach((el, i) => el.classList.toggle('on', i === at)));
    }), { rootMargin: '-50% 0px -50% 0px' });
    words.forEach(w => middle.observe(w));
  }

  // The yes and no that can be tried.
  const ask = $('[data-ask]');
  if (ask) {
    const said = $('.said', ask), buttons = $$('[data-answer]', ask);
    const line = (who, text) => { const p = document.createElement('p'); p.className = 'm ' + who; p.textContent = text; said.append(p); };
    buttons.forEach(b => {
      b.disabled = false;
      b.addEventListener('click', () => {
        said.textContent = '';
        line('me', b.textContent);
        line('them', b.dataset.answer === 'yes' ? 'Sent to Sam.' : 'Okay, I didn’t send it.');
        buttons.forEach(x => x.setAttribute('aria-pressed', x === b));
      });
    });
  }

  // The phone and the computer: one text goes over, the work is done, the answer comes back.
  const scene = $('[data-scene]');
  if (!scene) return;
  const messages = $$('[data-at]', scene), states = $$('[data-state]', scene), packet = $('.packet', scene);
  const pause = $('[data-pause]'), phone = $('.phone .thread', scene), computer = $('.display', scene);
  const dot = () => window.livingDot_;
  const state = i => states.forEach((s, k) => s.classList.toggle('on', k === i));
  const fly = back => {
    if (!packet.animate) return;
    const box = scene.getBoundingClientRect();
    const mid = el => { const r = el.getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; };
    let from = mid(phone), to = mid(computer);
    if (back) [from, to] = [to, from];
    const at = (p, s) => `translate(${p[0]}px, ${p[1]}px) scale(${s})`;
    const half = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 50];
    packet.animate([{ transform: at(from, .4), opacity: 0 }, { transform: at(half, 1.2), opacity: 1 }, { transform: at(to, .5), opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.45,0,.4,1)' });
  };
  const cues = [
    [900, () => fly(false)],
    [1700, () => { state(1); dot()?.set(1, 'checking'); }],
    [2900, () => { state(2); dot()?.set(6); fly(true); }],
    [4600, () => { state(0); dot()?.set(1); }],
    [6600, () => fly(false)],
    [7400, () => { state(3); dot()?.set(6); fly(true); }],
    [9000, () => dot()?.set(1)],
  ];
  const END = 12500;
  let clock = 0, timer = 0, stopped = false, visible = true;
  const draw = (from, to) => {
    messages.forEach(m => m.classList.toggle('off', +m.dataset.at > to));
    cues.forEach(([at, run]) => { if (at > from && at <= to) run(); });
  };
  const tick = () => {
    const before = clock;
    clock += 100;
    if (clock >= END) { clock = 0; state(0); dot()?.set(1); }
    draw(clock ? before : -1, clock);
  };
  const run = () => {
    const on = !stopped && visible && !document.hidden && !still.matches;
    if (on && !timer) timer = setInterval(tick, 100);
    if (!on && timer) { clearInterval(timer); timer = 0; }
  };
  const rest = () => { messages.forEach(m => m.classList.remove('off')); state(3); dot()?.set(1); };
  const start = () => {
    pause.hidden = still.matches;
    if (still.matches) { run(); rest(); } else { clock = 0; state(0); draw(-1, 0); run(); }
    scene.classList.add('live');
  };
  pause.addEventListener('click', () => { stopped = !stopped; pause.textContent = stopped ? 'Play' : 'Pause'; run(); });
  document.addEventListener('visibilitychange', run);
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(scene);
  still.addEventListener('change', start);
  start();
})();
