(() => {
  const video = document.getElementById('story-video-player');
  const sound = document.getElementById('story-video-sound');
  if (!video || !sound) return;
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
