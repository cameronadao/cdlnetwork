/* Newsletter forms come from Kit: request one only when the visitor opens it. */
document.addEventListener('toggle', (event) => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement) || !details.open) return;
    const slot = details.querySelector('[data-kit-form]:empty');
    if (!slot) return;
    const uid = slot.dataset.kitForm;
    const form = document.createElement('script');
    form.async = true;
    form.dataset.uid = uid;
    form.src = `https://cdbprojects.kit.com/${uid}/index.js`;
    form.addEventListener('error', () => {
        const link = document.createElement('a');
        link.href = `https://cdbprojects.kit.com/${uid}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = document.documentElement.lang === 'fr' ? 'Ouvrir le formulaire ↗' : 'Open the form ↗';
        slot.replaceChildren(link);
    });
    slot.append(form);
}, true);

/* Load the shared privacy controls automatically on future pages using the site-wide script. */
if (!document.querySelector('script[src="/js/cookie-consent.js"]')) {
    const consentScript = document.createElement('script');
    consentScript.src = '/js/cookie-consent.js';
    document.head.append(consentScript);
}


/* =========================================
   CDB PROJECTS — JAVASCRIPT
========================================= */


window.CDL_PROMOTION_PRICING = Object.freeze({
    startsAt: new Date("2026-11-27T00:00:00+01:00").getTime(),
    endsAt: new Date("2026-12-01T00:00:00+01:00").getTime(),
    isActive() {
        const now = Date.now();
        return now >= this.startsAt && now < this.endsAt;
    },
    discountedAmount(amount) {
        const value = Number(amount);
        if (!Number.isFinite(value) || value <= 0 || !this.isActive()) return value;
        return Math.round(value * 50) / 100;
    }
});

document.addEventListener("DOMContentLoaded", () => {
    // Announce the Christmas sale across every page using the shared site script.
    if (!document.querySelector("[data-christmas-sale-banner]")) {
        const saleBanner = document.createElement("aside");
        saleBanner.className = "christmas-sale-banner";
        saleBanner.dataset.christmasSaleBanner = "";
        const saleEndsAt = Date.parse("2026-12-27T00:00:00+01:00");
        const updateTimer = () => {
            const remaining = Math.max(0, saleEndsAt - Date.now());
            saleBanner.hidden = remaining === 0;
            if (!remaining) {
                saleBanner.style.display = "none";
                return false;
            }
            const seconds = Math.ceil(remaining / 1000);
            const days = Math.floor(seconds / 86400);
            const hours = Math.floor(seconds / 3600) % 24;
            const minutes = Math.floor(seconds / 60) % 60;
            const pad = value => String(value).padStart(2, "0");
            const timer = saleBanner.querySelector(".christmas-sale-timer");
            if (timer) {
                const french = (window.CDL_I18N?.language || document.documentElement.lang) === "fr";
                const units = [[days, french ? "J" : "D"], [pad(hours), "H"],
                    [pad(minutes), "M"], [pad(seconds % 60), "S"]];
                timer.innerHTML = units.map(([value, unit]) =>
                    '<span class="christmas-sale-timer-unit"><span class="christmas-sale-unit-label">' + unit + '</span><span class="christmas-sale-unit-value">' + value + '</span></span>'
                ).join("");
            }
            return true;
        };
        const renderSaleBanner = () => {
            const language = window.CDL_I18N?.language || document.documentElement.lang || "en";
            saleBanner.innerHTML = language === "fr"
                ? '<span class="christmas-sale-copy">-50 % sur tous les produits de Noël</span><span class="christmas-sale-code">Réduction appliquée automatiquement</span><span>Jusqu’au 26 décembre 2026 inclus</span><span class="christmas-sale-timer" aria-hidden="true"></span>'
                : '<span class="christmas-sale-copy">50% off all Christmas products</span><span class="christmas-sale-code">Discount applied automatically</span><span>Through December 26, 2026</span><span class="christmas-sale-timer" aria-hidden="true"></span>';
            updateTimer();
        };
        renderSaleBanner();
        const header = document.querySelector(".header");
        if (header) header.insertAdjacentElement("afterend", saleBanner);
        else document.body.prepend(saleBanner);
        document.addEventListener("cdl:languagechange", renderSaleBanner);
        if (Date.now() < saleEndsAt) {
            const timerId = window.setInterval(() => {
                if (!updateTimer()) {
                    window.clearInterval(timerId);
                    document.removeEventListener("cdl:languagechange", renderSaleBanner);
                }
            }, 1000);
        }

    }


    // Make the service directory reachable from every shared navigation.
    const offerNav = document.querySelector(".nav-menu");
    if (offerNav && !offerNav.querySelector("[data-offer-directory-link]")) {
        const link = document.createElement("a");
        link.href = "/prestations";
        link.className = "nav-link offer-nav-link";
        link.dataset.offerDirectoryLink = "";
        link.innerHTML = '<span data-home-lang="fr">Prestations</span><span data-home-lang="en">Services</span>';
        const firstLink = offerNav.querySelector(":scope > .nav-link");
        if (firstLink) firstLink.insertAdjacentElement("afterend", link);
        else offerNav.prepend(link);
    }

    // Add the OnTourWithCam page to the shared navigation on every site page.
    const primaryNav = document.querySelector(".nav-menu");
    if (primaryNav && !primaryNav.querySelector('[data-ontourwithcam-link]')) {
        const onTourLink = document.createElement("a");
        onTourLink.href = "/ontourwithcam.html";
        onTourLink.className = "nav-link";
        onTourLink.textContent = "OnTourWithCam";
        onTourLink.dataset.ontourwithcamLink = "";
        const navCta = primaryNav.querySelector(".nav-cta");
        if (navCta) primaryNav.insertBefore(onTourLink, navCta);
        else primaryNav.append(onTourLink);
    }

    // Keep marketplace links available in the shared footer on every page.
    const footerMain = document.querySelector(".footer-main");
    if (footerMain && !footerMain.querySelector(".footer-stores")) {
        const stores = document.createElement("div");
        stores.className = "footer-column footer-stores";
        stores.innerHTML = `
            <h4><span data-home-lang="en">OUR STORES</span><span data-home-lang="fr">NOS BOUTIQUES</span></h4>
            <a href="https://payhip.com/cdlnetwork" target="_blank" rel="noopener noreferrer">Payhip ↗</a>
            <a href="https://www.etsy.com/shop/CDLNetwork" target="_blank" rel="noopener noreferrer">Etsy ↗</a>
            <a href="https://books.apple.com/us/author/cdl-network/id6802080396" target="_blank" rel="noopener noreferrer">Apple Books ↗</a>
        `;
        const social = footerMain.querySelector(".footer-social");
        footerMain.insertBefore(stores, social || null);
    }

    /* =====================================
       1. MOBILE NAVIGATION
    ===================================== */

    const menuToggle = document.querySelector("#menu-toggle");
    const menuLinks = document.querySelectorAll(".nav-menu a");

    // Close menu when a navigation link is clicked
    menuLinks.forEach(link => {
        link.addEventListener("click", () => {
            if (menuToggle) {
                menuToggle.checked = false;
            }
        });
    });

    // Close menu with Escape key
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && menuToggle) {
            menuToggle.checked = false;
        }
    });


    /* =====================================
       2. SCROLL REVEAL ANIMATIONS
    ===================================== */

    const revealElements = document.querySelectorAll(`
        .intro-content,
        .section-heading,
        .expertise-card,
        .product-item,
        .service-row,
        .portfolio-item,
        .resources-content,
        .about-grid,
        .contact-content
    `);

    const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!reduceMotion && "IntersectionObserver" in window) {

        revealElements.forEach(element => {
            element.classList.add("reveal");
        });

        const revealObserver = new IntersectionObserver(
            (entries, observer) => {

                entries.forEach(entry => {

                    if (entry.isIntersecting) {

                        entry.target.classList.add("is-visible");

                        observer.unobserve(entry.target);
                    }

                });

            },
            {
                threshold: 0.12,
                rootMargin: "0px 0px -40px 0px"
            }
        );

        revealElements.forEach(element => {
            revealObserver.observe(element);
        });

    }


    /* =====================================
       3. HEADER SCROLL EFFECT
    ===================================== */

    const header = document.querySelector(".header");

    function updateHeader() {

        if (!header) return;

        if (window.scrollY > 50) {
            header.classList.add("header-scrolled");
        } else {
            header.classList.remove("header-scrolled");
        }

    }

    window.addEventListener("scroll", updateHeader, {
        passive: true
    });

    updateHeader();


    /* =====================================
       4. SCROLL PROGRESS BAR
    ===================================== */

    const progressBar = document.querySelector(
        ".scroll-progress-bar"
    );

    function updateProgressBar() {

        if (!progressBar) return;

        const scrollableHeight =
            document.documentElement.scrollHeight -
            window.innerHeight;

        const progress = scrollableHeight > 0
            ? (window.scrollY / scrollableHeight) * 100
            : 0;

        progressBar.style.width = `${progress}%`;

    }

    window.addEventListener("scroll", updateProgressBar, {
        passive: true
    });

    updateProgressBar();


    /* =====================================
       5. BACK TO TOP BUTTON
    ===================================== */

    const backToTop = document.querySelector(".back-to-top");

    function updateBackToTop() {

        if (!backToTop) return;

        if (window.scrollY > 500) {
            backToTop.classList.add("visible");
        } else {
            backToTop.classList.remove("visible");
        }

    }

    if (backToTop) {

        backToTop.addEventListener("click", () => {

            window.scrollTo({
                top: 0,
                behavior: reduceMotion ? "instant" : "smooth"
            });

        });

        window.addEventListener("scroll", updateBackToTop, {
            passive: true
        });

        updateBackToTop();

    }


    /* =====================================
       6. CURRENT YEAR IN FOOTER
    ===================================== */

    const currentYear = document.querySelector("#current-year");

    if (currentYear) {
        currentYear.textContent = new Date().getFullYear();
    }


    /* =====================================
       7. ACTIVE NAVIGATION LINK
    ===================================== */

    const sections = document.querySelectorAll(
        "main section[id]"
    );

    const navItems = document.querySelectorAll(
        ".nav-menu .nav-link"
    );

    if ("IntersectionObserver" in window) {

        const sectionObserver = new IntersectionObserver(
            entries => {

                entries.forEach(entry => {

                    if (!entry.isIntersecting) return;

                    const currentId = entry.target.id;

                    navItems.forEach(link => {

                        const isActive =
                            link.getAttribute("href") === `#${currentId}`;

                        link.classList.toggle("active", isActive);

                    });

                });

            },
            {
                rootMargin: "-35% 0px -55% 0px"
            }
        );

        sections.forEach(section => {
            sectionObserver.observe(section);
        });

    }


    /* =====================================
       8. PRODUCT CARD INTERACTIONS
    ===================================== */

    const productCards = document.querySelectorAll(
        ".product-item"
    );

    productCards.forEach(card => {

        const image = card.querySelector(".product-image");

        if (!image) return;

        card.addEventListener("mouseenter", () => {
            card.classList.add("product-active");
        });

        card.addEventListener("mouseleave", () => {
            card.classList.remove("product-active");
        });

    });


    /* =====================================
       9. DYNAMIC COPYRIGHT
    ===================================== */

    const copyright = document.querySelector(
        ".copyright-year"
    );

    if (copyright) {
        copyright.textContent = new Date().getFullYear();
    }


    /* =====================================
       10. SMOOTH ANCHOR NAVIGATION
    ===================================== */

    const anchorLinks = document.querySelectorAll(
        'a[href^="#"]'
    );

    anchorLinks.forEach(link => {

        link.addEventListener("click", event => {

            const targetId = link.getAttribute("href");

            if (!targetId || targetId === "#") return;

            const target = document.querySelector(targetId);

            if (!target) return;

            event.preventDefault();

            target.scrollIntoView({
                behavior: reduceMotion ? "instant" : "smooth",
                block: "start"
            });

        });

    });


    console.log("CDB Projects — Website initialized successfully.");

});



/* =========================================
   CDB PROJECTS — SCROLL REVEAL
========================================= */

document.documentElement.classList.add("js");

document.addEventListener("DOMContentLoaded", () => {

    const elements = document.querySelectorAll(
        ".reveal, .reveal-left, .reveal-right"
    );

    // Respect accessibility preferences
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        elements.forEach(element => {
            element.classList.add("is-visible");
        });
        return;
    }

    // Browser compatibility fallback
    if (!("IntersectionObserver" in window)) {
        elements.forEach(element => {
            element.classList.add("is-visible");
        });
        return;
    }

    const observer = new IntersectionObserver((entries, observer) => {

        entries.forEach(entry => {

            if (entry.isIntersecting) {

                entry.target.classList.add("is-visible");

                observer.unobserve(entry.target);

            }

        });

    }, {
        threshold: 0.12,
        rootMargin: "0px 0px -40px 0px"
    });

    elements.forEach(element => {
        observer.observe(element);
    });

});


/* =========================================
   CDB PROJECTS — MOBILE NAVIGATION
========================================= */

document.addEventListener("DOMContentLoaded", () => {

    const menuButton = document.querySelector("#menu-toggle");
    const navMenu = document.querySelector("#primary-navigation");
    const dropdown = document.querySelector(".nav-dropdown");
    const dropdownButton = document.querySelector(".mobile-dropdown-toggle") || document.querySelector(".dropdown-toggle");

    if (!menuButton || !navMenu || !dropdown || !dropdownButton) {
        return;
    }

    const isMobile = () => window.innerWidth <= 900;

    function closeDropdown() {
        dropdown.classList.remove("is-open");
        dropdownButton.setAttribute("aria-expanded", "false");
    }

    function closeMenu() {
        navMenu.classList.remove("is-open");
        menuButton.setAttribute("aria-expanded", "false");
        menuButton.setAttribute("aria-label", "Open navigation menu");
        document.body.classList.remove("menu-open");
        closeDropdown();
    }

    function toggleMenu() {
        const isOpen = navMenu.classList.toggle("is-open");

        menuButton.setAttribute("aria-expanded", String(isOpen));
        menuButton.setAttribute(
            "aria-label",
            isOpen ? "Close navigation menu" : "Open navigation menu"
        );

        document.body.classList.toggle("menu-open", isOpen);

        if (!isOpen) {
            closeDropdown();
        }
    }

    menuButton.addEventListener("click", toggleMenu);

    dropdownButton.addEventListener("click", () => {
        const isOpen = dropdown.classList.toggle("is-open");

        dropdownButton.setAttribute("aria-expanded", String(isOpen));
    });

    navMenu.querySelectorAll("a, [data-contact-modal-open]").forEach(link => {
        link.addEventListener("click", () => {
            if (isMobile()) {
                closeMenu();
            }
        });
    });

    document.addEventListener("click", event => {
        if (
            isMobile() &&
            navMenu.classList.contains("is-open") &&
            !navMenu.contains(event.target) &&
            !menuButton.contains(event.target)
        ) {
            closeMenu();
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeMenu();
            menuButton.focus();
        }
    });

    window.addEventListener("resize", () => {
        if (!isMobile()) {
            closeMenu();
        }
    });

});

/* ========================================
   FAQ ACCORDION
======================================== */

document.addEventListener("DOMContentLoaded", () => {
    const faqItems = document.querySelectorAll(".faq-item");

    faqItems.forEach((item) => {
        const button = item.querySelector(".faq-question");
        const answer = item.querySelector(".faq-answer");

        if (!button || !answer) return;

        button.addEventListener("click", () => {
            const isCurrentlyOpen =
                button.getAttribute("aria-expanded") === "true";

            // Close all FAQ items
            faqItems.forEach((otherItem) => {
                const otherButton =
                    otherItem.querySelector(".faq-question");
                const otherAnswer =
                    otherItem.querySelector(".faq-answer");

                otherItem.classList.remove("is-open");
                otherButton.setAttribute("aria-expanded", "false");
                otherAnswer.hidden = true;
            });

            // Open the selected item if it was previously closed
            if (!isCurrentlyOpen) {
                item.classList.add("is-open");
                button.setAttribute("aria-expanded", "true");
                answer.hidden = false;
            }
        });
    });
});

/* ========================================
   BLACK FRIDAY + CYBER MONDAY COUNTDOWN
======================================== */

document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".header");
    if (!header || document.querySelector(".store-promo-banner")) return;

    const saleStartsAt = new Date("2026-11-27T00:00:00+01:00").getTime();
    const saleEndsAt = new Date("2026-12-01T00:00:00+01:00").getTime();
    const translate = (text) => window.CDL_I18N ? window.CDL_I18N.t(text) : text;
    const banner = document.createElement("aside");

    banner.className = "store-promo-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", translate("Black Friday and Cyber Monday offer"));
    banner.innerHTML = `
        <div class="store-promo-inner">
            <div class="store-promo-copy">
                <p class="store-promo-event">Black Friday + Cyber Monday</p>
                <p class="store-promo-discount" data-promo-discount></p>
                <p class="store-promo-dates" data-promo-dates></p>
            </div>
            <div class="store-promo-timer" role="timer" aria-live="off">
                <span class="store-promo-timer-label" data-promo-label></span>
                <div class="store-promo-units">
                    <span><strong data-promo-days>00</strong><small data-promo-days-label></small></span>
                    <span><strong data-promo-hours>00</strong><small data-promo-hours-label></small></span>
                    <span><strong data-promo-minutes>00</strong><small data-promo-minutes-label></small></span>
                    <span><strong data-promo-seconds>00</strong><small data-promo-seconds-label></small></span>
                </div>
            </div>
        </div>`;

    header.insertAdjacentElement("afterend", banner);

    const pad = (value) => String(value).padStart(2, "0");
    let intervalId;

    function updateCountdown() {
        const now = Date.now();
        if (now >= saleEndsAt) {
            banner.remove();
            window.clearInterval(intervalId);
            return;
        }

        const saleIsActive = now >= saleStartsAt;
        const secondsRemaining = Math.max(0, Math.floor(((saleIsActive ? saleEndsAt : saleStartsAt) - now) / 1000));
        const days = Math.floor(secondsRemaining / 86400);
        const hours = Math.floor((secondsRemaining % 86400) / 3600);
        const minutes = Math.floor((secondsRemaining % 3600) / 60);
        const seconds = secondsRemaining % 60;

        banner.setAttribute("aria-label", translate("Black Friday and Cyber Monday offer"));
        banner.querySelector("[data-promo-discount]").textContent = translate("50% off the entire store");
        banner.querySelector("[data-promo-dates]").textContent = translate("Nov 27, 2026, 00:00 – Dec 1, 2026, 00:00 (Paris time)");
        banner.querySelector("[data-promo-label]").textContent = translate(saleIsActive ? "Ends in" : "Starts in");
        banner.querySelector("[data-promo-days]").textContent = pad(days);
        banner.querySelector("[data-promo-hours]").textContent = pad(hours);
        banner.querySelector("[data-promo-minutes]").textContent = pad(minutes);
        banner.querySelector("[data-promo-seconds]").textContent = pad(seconds);
        banner.querySelector("[data-promo-days-label]").textContent = translate("days");
        banner.querySelector("[data-promo-hours-label]").textContent = translate("hours");
        banner.querySelector("[data-promo-minutes-label]").textContent = translate("minutes");
        banner.querySelector("[data-promo-seconds-label]").textContent = translate("seconds");
    }

    document.addEventListener("cdl:languagechange", updateCountdown);
    updateCountdown();
    if (banner.isConnected) intervalId = window.setInterval(updateCountdown, 1000);
});

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-swipe-carousel]").forEach((carousel) => {
        let startX = 0;
        let startScrollLeft = 0;
        let isPointerDown = false;
        let didDrag = false;

        carousel.addEventListener("pointerdown", (event) => {
            if (event.pointerType !== "mouse" || event.button !== 0) return;
            startX = event.clientX;
            startScrollLeft = carousel.scrollLeft;
            isPointerDown = true;
            didDrag = false;
        });

        carousel.addEventListener("pointermove", (event) => {
            if (!isPointerDown) return;
            const distance = startX - event.clientX;
            if (Math.abs(distance) > 5) {
                didDrag = true;
                carousel.classList.add("is-dragging");
                carousel.scrollLeft = startScrollLeft + distance;
            }
        });

        const finishDrag = () => {
            isPointerDown = false;
            carousel.classList.remove("is-dragging");
            window.setTimeout(() => { didDrag = false; }, 0);
        };

        window.addEventListener("pointerup", finishDrag);
        window.addEventListener("pointercancel", finishDrag);

        carousel.addEventListener("click", (event) => {
            if (!didDrag) return;
            event.preventDefault();
            event.stopPropagation();
            didDrag = false;
        }, true);
    });
});

/* Seasonal decoration, scheduled in Paris time. */
(() => {
    const calendar = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Paris', month: 'numeric', day: 'numeric'
    });
    function season() {
        const parts = Object.fromEntries(calendar.formatToParts(new Date()).map(p => [p.type, p.value]));
        const month = Number(parts.month), day = Number(parts.day);
        if (month === 12 && day <= 26) return 'snow';
        if (month === 1 && day === 1) return 'fireworks';
        if (month === 2 && day === 14) return 'hearts';
        return '';
    }
    function init() {
        if (window.__cdbSeasonalDecoration) return;
        window.__cdbSeasonalDecoration = true;
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let canvas, ctx, mode = '', frame = 0, last = 0, burst = 0;
        let width = 0, height = 0, particles = [];
        function resize() {
            if (!canvas) return;
            width = window.innerWidth;
            height = window.innerHeight;
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        }
        function falling() {
            return {
                x: Math.random() * width, y: Math.random() * height,
                size: mode === 'snow' ? 1 + Math.random() * 2.5 : 10 + Math.random() * 13,
                speed: 15 + Math.random() * 30, phase: Math.random() * Math.PI * 2
            };
        }
        function explode() {
            const x = width * (0.12 + Math.random() * 0.76);
            const y = height * (0.12 + Math.random() * 0.35);
            const hue = [38, 345, 205, 275][Math.floor(Math.random() * 4)];
            for (let i = 0; i < 38; i++) {
                const angle = Math.PI * 2 * i / 38;
                const speed = 35 + Math.random() * 70;
                particles.push({x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                    life: 0.8 + Math.random() * 0.7, hue});
            }
        }
        function drawHeart(x, y, s) {
            ctx.beginPath();
            ctx.moveTo(x, y + s * 0.8);
            ctx.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.6, y - s, x, y - s * 0.35);
            ctx.bezierCurveTo(x + s * 0.6, y - s, x + s * 1.5, y - s * 0.1, x, y + s * 0.8);
            ctx.fill();
        }
        function tick(time) {
            frame = requestAnimationFrame(tick);
            if (time - last < 33) return;
            const dt = last ? Math.min((time - last) / 1000, 0.08) : 0.033;
            last = time;
            ctx.clearRect(0, 0, width, height);
            if (mode === 'fireworks') {
                burst -= dt;
                if (burst <= 0) { explode(); burst = 1.2 + Math.random() * 1.2; }
                particles = particles.filter(p => p.life > 0);
                for (const p of particles) {
                    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
                    p.vx *= 0.98; p.vy += 38 * dt;
                    ctx.fillStyle = 'hsla(' + p.hue + ',90%,65%,' + Math.min(0.8, p.life * 0.65) + ')';
                    ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
                }
            } else {
                for (const p of particles) {
                    p.y += p.speed * dt;
                    p.x += Math.sin(time / 900 + p.phase) * 12 * dt;
                    if (p.y > height + 25) { p.y = -25; p.x = Math.random() * width; }
                    if (mode === 'snow') {
                        ctx.fillStyle = 'rgba(255,255,255,0.75)';
                        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
                    } else {
                        ctx.fillStyle = 'rgba(220,35,55,0.7)';
                        drawHeart(p.x, p.y, p.size);
                    }
                }
            }
        }
        function stop() {
            if (frame) cancelAnimationFrame(frame);
            frame = 0; last = 0;
            if (canvas) canvas.remove();
            canvas = null; ctx = null; particles = []; mode = '';
        }
        function refresh() {
            const next = motion.matches || document.hidden ? '' : season();
            if (next === mode) return;
            stop();
            if (!next) return;
            mode = next;
            canvas = document.createElement('canvas');
            canvas.setAttribute('aria-hidden', 'true');
            canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9990;';
            ctx = canvas.getContext('2d');
            if (!ctx) { stop(); return; }
            document.body.appendChild(canvas);
            resize();
            if (mode !== 'fireworks') {
                const count = mode === 'snow' ? Math.min(90, Math.ceil(width / 15)) : 18;
                particles = Array.from({length: count}, falling);
            }
            burst = 0;
            frame = requestAnimationFrame(tick);
        }
        window.addEventListener('resize', resize);
        document.addEventListener('visibilitychange', refresh);
        motion.addEventListener('change', refresh);
        window.setInterval(refresh, 30000);
        refresh();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
    else init();
})();

/* Valentine announcement, February 1 through 15 in Paris time. */
(() => {
    const yearFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric" });
    function initValentineBanner() {
        let banner = null;
        function update() {
            const now = Date.now();
            const year = yearFormatter.format(new Date(now));
            const start = Date.parse(year + "-02-01T00:00:00+01:00");
            const end = Date.parse(year + "-02-16T00:00:00+01:00");
            if (now < start || now >= end) {
                if (banner) { banner.remove(); banner = null; }
                return;
            }
            const french = (window.CDL_I18N?.language || document.documentElement.lang) === "fr";
            if (!banner) {
                banner = document.createElement("aside");
                banner.className = "valentine-sale-banner";
                const header = document.querySelector(".header");
                if (header) header.insertAdjacentElement("afterend", banner);
                else document.body.prepend(banner);
            }
            const seconds = Math.ceil((end - now) / 1000);
            const pad = n => String(n).padStart(2, "0");
            const units = [[Math.floor(seconds / 86400), french ? "J" : "D"],
                [pad(Math.floor(seconds / 3600) % 24), "H"],
                [pad(Math.floor(seconds / 60) % 60), "M"], [pad(seconds % 60), "S"]];
            const language = french ? "fr" : "en";
            if (banner.dataset.language !== language) {
                banner.dataset.language = language;
                banner.innerHTML = french
                    ? '<span class="valentine-sale-copy">−50 % sur les produits Amour et relations</span><span>Du 1er au 15 février inclus</span><span class="christmas-sale-timer" aria-hidden="true"></span>'
                    : '<span class="valentine-sale-copy">50% off Love &amp; Relationships products</span><span>February 1–15 inclusive</span><span class="christmas-sale-timer" aria-hidden="true"></span>';
            }
            banner.querySelector(".christmas-sale-timer").innerHTML = units.map(([value, unit]) =>
                '<span class="christmas-sale-timer-unit"><span class="christmas-sale-unit-label">' + unit +
                '</span><span class="christmas-sale-unit-value">' + value + '</span></span>'
            ).join("");
        }
        update();
        document.addEventListener("cdl:languagechange", update);
        window.setInterval(update, 1000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initValentineBanner, { once: true });
    else initValentineBanner();
})();

/* Spirituality promotion, February 9 through March 28, 2027, Paris time. */
window.CDB_SPIRITUALITY_SALE = Object.freeze({
    isActive() {
        const now = Date.now();
        return now >= Date.parse("2027-02-09T00:00:00+01:00") &&
            now < Date.parse("2027-03-29T00:00:00+02:00");
    },
    appliesTo(product) {
        const values = [product?.audience, product?.audiences, product?.marketSegments, product?.category, product?.subcategory];
        return values.flat(Infinity).some(value => String(value || "").trim().toLowerCase() === "spirituality");
    },
    discountedAmount(amount) {
        const value = Number(amount);
        return Number.isFinite(value) && value > 0 ? Math.round(value * 50) / 100 : value;
    }
});
(() => {
    function initSpiritualityBanner() {
        let banner = null;
        function update() {
            if (!window.CDB_SPIRITUALITY_SALE.isActive()) {
                if (banner) { banner.remove(); banner = null; }
                return;
            }
            const french = (window.CDL_I18N?.language || document.documentElement.lang) === "fr";
            if (!banner) {
                banner = document.createElement("aside");
                banner.className = "spirituality-sale-banner";
                const header = document.querySelector(".header");
                if (header) header.insertAdjacentElement("afterend", banner);
                else document.body.prepend(banner);
            }
            const lang = french ? "fr" : "en";
            if (banner.dataset.language !== lang) {
                banner.dataset.language = lang;
                banner.innerHTML = french
                    ? '<strong>−50 % sur tous les produits Spiritualité</strong><span>Du 9 février au 28 mars 2027 inclus</span>'
                    : '<strong>50% off all Spirituality products</strong><span>February 9 through March 28, 2027</span>';
            }
        }
        update();
        document.addEventListener("cdl:languagechange", update);
        window.setInterval(update, 30000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initSpiritualityBanner, { once: true });
    else initSpiritualityBanner();
})();


// Load the seasonal decoration on pages using the shared site script.
if (!document.querySelector('script[data-cdb-santa-loader]')) {
    const loader = document.createElement('script');
    loader.src = '/js/santa.js';
    loader.dataset.cdbSantaLoader = '';
    document.head.appendChild(loader);
}

;(()=>{
 function place(){
 // A localized route behaves like the original page it was built from.
 const source=Object.entries(window.CDB_LOCALE_ROUTES?.aliases||{}).find(([alias,routes])=>!alias.endsWith('.html')&&Object.values(routes).includes(location.pathname))?.[0]
 const path=(source||location.pathname).replace(/\.html$/,'').replace(/\/$/,'')
 const fr=document.documentElement.lang.startsWith('fr')
 const footer=[...document.querySelectorAll('.footer-column')].find(e=>e.querySelector('a[href*="privacy-policy"],a[href*="confidentialite"]'))
 function add(root,slug,label){
   if(!root || root.querySelector('[data-cdb-link="'+slug+'"]'))return
   const a=document.createElement('a')
   a.href='/'+slug;a.target='_blank';a.rel='noopener noreferrer';a.dataset.cdbLink=slug
   a.textContent=label+' ↗';root.append(a)
 }
 add(footer,'partenariat',fr?'Partenariat':'Partnership')
 add(footer,'support',fr?'Assistance':'Support')
 if(!/^\/(prestations|pricing\/tarifs|web-design|landing-page|e-commerce|website-redesign|maintenance|ai-content|business-development|creation-site-vitrine|creation-site-ecommerce|site-internet-independant|site-internet-beaute-formation|refonte-site-internet|maintenance-site-internet|creation-landing-page|creation-site-internet-essonne|video-publicitaire-ia|photographie-produit-ia|visuels-publicitaires-ia|services-ia|mannequin-virtuel-ia|ugc-ia)$/.test(path))return
 const main=document.querySelector('main')||document.querySelector('footer')?.parentElement
 if(!main||document.getElementById('cdb-actions'))return
 const row=document.createElement('nav');row.id='cdb-actions';row.ariaLabel=fr?'Votre projet':'Your project'
 row.style.cssText='display:flex;gap:14px;justify-content:center;flex-wrap:wrap;background:#101010;padding:32px 5%'
 add(row,fr?'devis':'quote',fr?'Demander un devis':'Request a quote')
 if(/web-design|website-redesign|maintenance|creation-site|refonte/.test(path))add(row,'audit',fr?'Demander un audit':'Request an audit')
 if(/maintenance/.test(path))add(row,'support',fr?'Demander une assistance':'Get support')
 for(const a of row.children)a.style.cssText='color:white;border:1px solid #888;padding:14px 22px;font:600 15px var(--font-body,sans-serif);border-radius:4px'
 if(main.tagName==='MAIN')main.append(row);else document.querySelector('footer').before(row)
 }
 window.addEventListener('load',place)
 new MutationObserver(()=>{document.querySelectorAll('[data-cdb-link],#cdb-actions').forEach(e=>e.remove());place()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
})()
