(() => {
  const video = document.querySelector('.intro-film-video');
  if (!video) return;

  const mobileViewport = window.matchMedia('(max-width: 767px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = !reducedMotion.matches;
  video.playsInline = true;

  function startPlayback() {
    if (reducedMotion.matches) return;
    video.muted = true;
    video.play().catch(() => {});
  }

  video.addEventListener('loadeddata', startPlayback);
  video.addEventListener('canplay', startPlayback);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && video.paused) startPlayback();
  });

  function updateIntroVideo() {
    const language = window.CDL_I18N?.language || document.documentElement.lang || 'en';
    const layout = mobileViewport.matches ? 'mobile' : 'desktop';
    const source = video.dataset[`${language === 'fr' ? 'fr' : 'en'}${layout === 'mobile' ? 'Mobile' : 'Desktop'}`];
    if (!source || video.getAttribute('src') === source) return;

    video.setAttribute('src', source);
    video.load();
    startPlayback();
  }

  function updateMotionPreference() {
    video.autoplay = !reducedMotion.matches;
    if (reducedMotion.matches) video.pause();
    else updateIntroVideo();
  }

  function start() {
    document.addEventListener('cdl:languagechange', updateIntroVideo);
    mobileViewport.addEventListener('change', updateIntroVideo);
    reducedMotion.addEventListener('change', updateMotionPreference);
    updateMotionPreference();
    // Without autoplay the visitor still needs a file to play.
    if (reducedMotion.matches) updateIntroVideo();
  }

  // The film sits below the message: download it only when it is about to be seen.
  if (!('IntersectionObserver' in window)) { start(); return; }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    start();
  }, { rootMargin: '200px' });
  observer.observe(video);
})();
