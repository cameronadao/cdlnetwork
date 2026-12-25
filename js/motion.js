/* CDB Projects — motion layer.
   Content is hidden only here, only below the fold, and only next to the observer that shows it:
   without this file (or without its APIs) every page stays fully visible.
   Durations and easings mirror the "MOTION" section of css/style.css. */
(() => {
  if (window.__cdbMotion) return;
  window.__cdbMotion = true;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.22, 1, .36, 1)';
  const canAnimate = 'animate' in Element.prototype;
  const moving = () => canAnimate && !reduced.matches;

  /* 1. The ↗ of every link leaves through the corner it points to, and comes back. */
  const tagArrows = (root) => root.querySelectorAll('a span, a b, button span').forEach((node) => {
    if (!node.childElementCount && /^↗$/.test(node.textContent.trim())) node.classList.add('cdb-arrow');
  });

  /* 2. Entrances. */
  const CARDS = '.expertise-card, .product-card, .service-row, .portfolio-item, .faq-item, .web-service-card, .service-offering, .directory-card, .pricing-card, .category-product-card, .contact-card, .story-card, .value-card, .ontour-platform-card, .ai-home-grid > article';
  const BLOCKS = '.section-heading, .intro-grid, .web-services-heading, .discovery-heading, .pricing-section-heading, .articles-heading, .resources-content, .resource-visual, .about-grid, .contact-content, .testimonials-grid';

  // Each artwork opens from its closed state to the pose already drawn in the CSS.
  const pieces = [
    ['.art-document-front', () => ({ transform: 'rotate(0deg) translateX(0)' }), 150],
    ['.art-document-back', () => ({ transform: 'rotate(0deg) translate(0, 0)' }), 150],
    ['.browser-window', () => ({ transform: 'rotate(0deg) translateY(34px)' }), 120],
    ['.ai-art-orbit', () => ({ transform: 'rotate(-150deg) scaleY(.55)' }), 100],
    ['.bd-visual > span', (i) => ({ transform: `translateX(${-28 - i * 10}px)`, opacity: 0 }), 200, 110],
    ['.resource-sheet', () => ({ transform: 'rotate(0deg)' }), 150],
    ['.portfolio-image > img', () => ({ transform: 'scale(1.08)' }), 0]
  ];
  const openArtwork = (host, delay) => pieces.forEach(([selector, from, wait, step = 0]) => {
    host.querySelectorAll(selector).forEach((part, i) => {
      part.animate([{ offset: 0, ...from(i) }], { duration: 1000, delay: delay + wait + i * step, easing: EASE, fill: 'backwards' });
    });
  });

  const show = (element, order) => {
    element.classList.remove('motion-wait');
    if (!moving()) return;
    const delay = Math.min(order, 4) * 70;
    const from = element.matches('.service-row') ? 'translateX(-20px)' : 'translateY(22px)';
    element.animate([{ opacity: 0, transform: from }, { opacity: 1 }],
      { duration: 620, delay, easing: EASE, fill: 'backwards' });
    openArtwork(element, delay);
  };

  function setUpEntrances() {
    if (!moving() || !('IntersectionObserver' in window)) return;
    const all = [...document.querySelectorAll(`${CARDS}, ${BLOCKS}`)];
    const observer = new IntersectionObserver((entries) => {
      const order = new Map();
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
        const rank = order.get(target.parentElement) || 0;
        order.set(target.parentElement, rank + 1);
        observer.unobserve(target);
        show(target, rank);
      });
    }, { rootMargin: '0px 0px -7% 0px' });

    // What the visitor already sees never disappears, folded content is left alone,
    // and nested blocks move once, with their parent.
    all.filter((element) => {
      const box = element.getBoundingClientRect();
      return box.height && !element.closest('details:not([open])') && box.top > innerHeight && box.left < innerWidth && box.right > 0 &&
        !element.parentElement.closest(`${CARDS}, ${BLOCKS}`);
    }).forEach((element) => {
      element.classList.add('motion-wait');
      observer.observe(element);
    });

    const showAll = () => {
      observer.disconnect();
      document.querySelectorAll('.motion-wait').forEach((element) => element.classList.remove('motion-wait'));
    };
    addEventListener('beforeprint', showAll);
    reduced.addEventListener('change', () => { if (reduced.matches) showAll(); });
  }

  /* 3. Shop and article lists: items that stay glide to their new place, new ones fade in. */
  function followList(grid) {
    let places = new Map();
    let width = 0;
    const read = () => new Map([...grid.children].map((item) => [
      item.querySelector('a[href]')?.getAttribute('href') || item,
      { item, left: item.offsetLeft, top: item.offsetTop }
    ]));
    new MutationObserver(() => {
      const next = read();
      const sameLayout = width === grid.clientWidth;
      if (moving()) {
        let entering = 0;
        next.forEach(({ item, left, top }, key) => {
          const box = item.getBoundingClientRect();
          if (box.top > innerHeight || box.bottom < 0) return;
          const before = places.get(key);
          if (!before) {
            item.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1 }],
              { duration: 380, delay: Math.min(entering++, 5) * 35, easing: EASE, fill: 'backwards' });
          } else if (sameLayout && (before.left !== left || before.top !== top)) {
            item.animate([{ transform: `translate(${before.left - left}px, ${before.top - top}px)` }, { transform: 'none' }],
              { duration: 420, easing: EASE });
          }
        });
      }
      places = next;
      width = grid.clientWidth;
      tagArrows(grid);
    }).observe(grid, { childList: true });
  }

  /* 4. The chosen cover travels to its own page (browsers with cross-page view transitions). */
  function carryCover() {
    let carried;
    const drop = () => { if (carried) carried.style.viewTransitionName = ''; carried = null; };
    document.addEventListener('click', (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest('.catalog-card a[href], .article-card a[href]');
      if (!link || link.target === '_blank' || link.origin !== location.origin) return;
      drop();
      carried = link.closest('.catalog-card, .article-card').querySelector('img');
      if (carried) carried.style.viewTransitionName = 'cdb-cover';
    });
    addEventListener('pageshow', (event) => { if (event.persisted) drop(); });
  }

  /* 5. The black panel of the home page answers the pointer, in depth. */
  function setUpHero() {
    const hero = document.querySelector('.hero');
    const panel = hero?.querySelector('.hero-visual');
    if (!panel || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let frame = 0;
    const move = (x, y) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        panel.style.setProperty('--px', x.toFixed(3));
        panel.style.setProperty('--py', y.toFixed(3));
      });
    };
    hero.addEventListener('pointermove', (event) => {
      if (!moving()) return;
      const box = hero.getBoundingClientRect();
      move((event.clientX - box.left) / box.width * 2 - 1, (event.clientY - box.top) / box.height * 2 - 1);
    }, { passive: true });
    hero.addEventListener('pointerleave', () => move(0, 0));
  }

  /* 6. Favourites: the heart confirms the tap. */
  document.addEventListener('click', (event) => {
    const heart = event.target.closest('[data-store-favorite]');
    if (!heart || !moving()) return;
    const beat = [{ scale: 1 }, { scale: 1.28, offset: .35 }, { scale: 1 }];
    heart.animate(beat, { duration: 360, easing: 'ease-out' });
    document.querySelectorAll('[data-store-count]').forEach((count) => count.animate(beat, { duration: 360, delay: 90, easing: 'ease-out' }));
  });

  tagArrows(document);
  document.addEventListener('cdl:languagechange', () => tagArrows(document));
  document.querySelectorAll('[data-catalog-grid], #articles-grid').forEach(followList);
  setUpEntrances();
  setUpHero();
  carryCover();
})();
