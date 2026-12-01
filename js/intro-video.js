(() => {
  const video = document.querySelector('.intro-film-video');
  if (!video) return;

  const mobileViewport = window.matchMedia('(max-width: 767px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function updateIntroVideo() {
    const language = window.CDL_I18N?.language || document.documentElement.lang || 'en';
    const layout = mobileViewport.matches ? 'mobile' : 'desktop';
    const source = video.dataset[`${language === 'fr' ? 'fr' : 'en'}${layout === 'mobile' ? 'Mobile' : 'Desktop'}`];
    if (!source || video.getAttribute('src') === source) return;

    video.setAttribute('src', source);
    video.load();
    if (!reducedMotion.matches) video.play().catch(() => {});
  }

  function updateMotionPreference() {
    video.autoplay = !reducedMotion.matches;
    updateIntroVideo();
  }

  document.addEventListener('cdl:languagechange', updateIntroVideo);
  mobileViewport.addEventListener('change', updateIntroVideo);
  reducedMotion.addEventListener('change', updateMotionPreference);
  updateMotionPreference();
})();
