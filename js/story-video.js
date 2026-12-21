(() => {
  const video = document.getElementById('story-video-player');
  const sound = document.getElementById('story-video-sound');
  if (!video) return;
  const mobile = window.matchMedia('(max-width: 767px)');
  const requested = new URLSearchParams(location.search).get('lang');
  let language = window.CDL_I18N?.language || requested || document.documentElement.lang;
  function selectSource() {
    const source = language === 'en'
      ? (mobile.matches ? video.dataset.enMobile : video.dataset.enDesktop)
      : video.dataset.fr;
    const current = video.querySelector('source');
    if (!source || !current || current.getAttribute('src') === source) return;
    const position = video.currentTime;
    const wasPlaying = !video.paused || video.autoplay;
    current.src = source;
    video.load();
    video.addEventListener('loadedmetadata', () => {
      if (position > 0 && position < video.duration) video.currentTime = position;
      if (wasPlaying) start();
    }, { once: true });
  }
  document.addEventListener('cdl:languagechange', (event) => {
    language = event.detail.language;
    selectSource();
  });
  mobile.addEventListener('change', selectSource);
  const panel = video.closest('[data-fullscreen-on-entry]');
  if (panel) {
    const story = panel.closest('.story-page');
    const header = document.querySelector('.header');
    if (story && header) {
      const resize = () => story.style.setProperty('--story-header-height', header.getBoundingClientRect().height + 'px');
      resize();
      window.addEventListener('resize', resize);
      if ('ResizeObserver' in window) new ResizeObserver(resize).observe(header);
    }
    if (panel.requestFullscreen) {
      const request = panel.requestFullscreen({ navigationUI: 'hide' });
      if (request && request.catch) request.catch(() => {});
    } else if (video.webkitEnterFullscreen) {
      try { video.webkitEnterFullscreen(); } catch (_) {}
    }
  }
  const updateSound = () => {
    if (sound) sound.hidden = !video.muted && video.volume > 0;
  };
  if (sound) {
    video.addEventListener('volumechange', updateSound);
    sound.addEventListener('click', () => {
      video.muted = false;
      video.volume = 1;
      video.play().catch(() => {});
      updateSound();
    });
  }
  const start = () => {
    video.muted = false;
    video.play().then(updateSound).catch(() => {
      // Browsers may require a user gesture for audible autoplay.
      video.muted = true;
      updateSound();
      video.play().catch(() => {});
    });
  };
  selectSource();
  if (video.hasAttribute('data-play-when-visible') && 'IntersectionObserver' in window) {
    let started = false;
    let resume = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
        if (!started) {
          started = true;
          start();
        } else if (resume) {
          resume = false;
          video.play().catch(() => {});
        }
      } else if (started && !entry.isIntersecting && !video.paused) {
        resume = true;
        video.pause();
      }
    }, { threshold: [0, 0.4] });
    observer.observe(video);
  } else {
    start();
  }
})();
