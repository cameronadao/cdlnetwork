/* CDB Santa decoration — December 24 and 25, Paris time. */
(() => {
    const clock = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Paris', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23'
    });
    const artwork = `<svg viewBox="0 0 260 155" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g fill="#eac878" opacity=".85">
        <path d="M12 74l3 5 6 1-5 3-1 6-4-5-6 1 4-5z"/>
        <circle cx="25" cy="99" r="2"/><circle cx="8" cy="106" r="1.5"/>
        <path d="M36 58l2 4 5 1-4 3-1 5-3-4-5 1 3-5z"/>
      </g>
      <g stroke="#704a31" stroke-width="2" stroke-linejoin="round">
        <rect x="36" y="61" width="38" height="33" rx="3" fill="#32684e"/>
        <path d="M51 61h7v33h-7zM36 73h38v5H36z" fill="#eac878" stroke="none"/>
        <rect x="64" y="72" width="30" height="24" rx="3" fill="#a92b38"/>
        <path d="M76 72h5v24h-5z" fill="#eac878" stroke="none"/>
      </g>
      <path d="M94 96Q96 71 122 67q28 4 36 29z" fill="#be2937" stroke="#81202b" stroke-width="2"/>
      <path d="M104 85l-13 9 10 5 17-11" fill="#f3eee4"/>
      <path d="M137 76q15-8 22-24l8 5q-5 23-22 34" fill="#be2937" stroke="#81202b" stroke-width="2"/>
      <g class="cdb-santa-wave">
        <path d="M156 55q-3-9 2-13 3-2 5 3l2-8q2-4 5-1 7 9-1 23z" fill="#b92335" stroke="#81202b" stroke-width="2"/>
        <path d="M155 53l15 5-3 6-15-5z" fill="#f3eee4"/>
      </g>
      <circle cx="121" cy="56" r="22" fill="#f2bc94"/>
      <path d="M99 58q-4 17 10 24 6 12 16 8 18-3 22-26-8 6-15 0-8 7-16 0-10 5-17-6z" fill="#fff6e8" stroke="#dfd5c7" stroke-width="1.5"/>
      <path d="M97 46q7-33 38-34 20 1 26 19-17-6-27 4l-7 11z" fill="#bc2939" stroke="#832231" stroke-width="2"/>
      <path d="M96 43q22-8 42-1l-1 9q-22-5-40 1z" fill="#fff6e8"/>
      <circle cx="160" cy="32" r="7" fill="#fff6e8"/>
      <circle cx="113" cy="55" r="2" fill="#382620"/><circle cx="130" cy="54" r="2" fill="#382620"/>
      <ellipse cx="122" cy="61" rx="5" ry="3.5" fill="#d98774"/>
      <path d="M41 92h141q15 0 20-16 7 17-8 30-10 15-31 16H76q-25-3-35-30z" fill="#a81f32" stroke="#742034" stroke-width="3"/>
      <path d="M43 94h136q14 0 23-17" fill="none" stroke="#efcc78" stroke-width="5" stroke-linecap="round"/>
      <path d="M70 121l5 13m77-12 8 12M48 137h133q28 0 34-18" fill="none" stroke="#d8ad58" stroke-width="5" stroke-linecap="round"/>
      <path d="M88 107q15 9 30 0t30 0" fill="none" stroke="#eac878" stroke-width="2"/>
    </svg>`;
    let santa = null, timer;
    function refresh() {
        const now = new Date();
        const parts = Object.fromEntries(clock.formatToParts(now).map(p => [p.type, Number(p.value)]));
        const active = parts.month === 12 && (parts.day === 24 || parts.day === 25);
        if (active && !document.hidden && !santa) {
            if (!document.querySelector('link[data-cdb-santa-style]')) {
                const style = document.createElement('link');
                style.rel = 'stylesheet';
                style.href = '/css/santa.css';
                style.dataset.cdbSantaStyle = '';
                document.head.appendChild(style);
            }
            santa = document.createElement('div');
            santa.className = 'cdb-santa-decoration';
            santa.setAttribute('aria-hidden', 'true');
            santa.innerHTML = artwork;
            document.body.appendChild(santa);
        } else if ((!active || document.hidden) && santa) {
            santa.remove();
            santa = null;
        }
        clearTimeout(timer);
        const seconds = 86400 - parts.hour * 3600 - parts.minute * 60 - parts.second;
        timer = setTimeout(refresh, Math.min(60000, Math.max(100, seconds * 1000 - now.getMilliseconds() + 30)));
    }
    document.addEventListener('visibilitychange', refresh);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, {once:true});
    else refresh();
})();
