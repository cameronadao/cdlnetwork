(() => {
  const video = document.getElementById('story-video-player');
  const sound = document.getElementById('story-video-sound');
  if (!video || !sound) return;
  const screen = document.getElementById('story-video-fullscreen');
  const panel = video.closest('[data-fullscreen-on-entry]');
  if (screen && panel) {
    const enter = () => {
      if (panel.requestFullscreen) {
        const request = panel.requestFullscreen({ navigationUI: 'hide' });
        if (request && request.catch) request.catch(() => {});
      } else if (video.webkitEnterFullscreen) {
        try { video.webkitEnterFullscreen(); } catch (_) {}
      }
    };
    screen.hidden = !(panel.requestFullscreen || video.webkitEnterFullscreen);
    screen.addEventListener('click', enter);
    document.addEventListener('fullscreenchange', () => {
      screen.hidden = Boolean(document.fullscreenElement);
    });
    // Browsers normally require a user gesture for fullscreen.
    enter();
  }
  const updateSound = () => { sound.hidden = !video.muted && video.volume > 0; };
  video.addEventListener('volumechange', updateSound);
  sound.addEventListener('click', () => {
    video.muted = false;
    video.volume = 1;
    video.play().catch(() => {});
    updateSound();
  });
  const start = () => {
    video.muted = false;
    video.play().then(updateSound).catch(() => {
      // Browsers may require a user gesture for audible autoplay.
      video.muted = true;
      updateSound();
      video.play().catch(() => {});
    });
  };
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
