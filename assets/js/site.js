// A Himitsu site behaviour: remembered platform, click-to-load player, filters, copy and share,
// and click tracking. Everything works without this file; it only improves the page.
(function () {
    'use strict';

    var PREF_KEY = 'ahimitsu.platform';

    function readPref() {
        try { return localStorage.getItem(PREF_KEY); } catch (e) { return null; }
    }
    function writePref(value) {
        try { localStorage.setItem(PREF_KEY, value); } catch (e) { /* private mode */ }
    }

    // Analytics: sends an event to whichever tool site.json configures. Nothing is sent otherwise.
    function track(name, data) {
        data = data || {};
        var label = [name, data.platform, data.target, data.from].filter(Boolean).join('/');
        if (window.goatcounter && window.goatcounter.count) {
            window.goatcounter.count({ path: label, title: name, event: true });
        }
        if (typeof window.gtag === 'function') {
            window.gtag('event', name, { platform: data.platform, track: data.target, placement: data.from, transport_type: 'beacon' });
        }
        if (window.location.hostname === 'localhost') {
            console.debug('[track]', label);
        }
    }

    var toastEl = document.querySelector('.toast');
    var toastTimer;
    function toast(message) {
        if (!toastEl) { return; }
        toastEl.textContent = message;
        toastEl.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2200);
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }
        var area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
        return Promise.resolve();
    }

    // Remembered platform: the main button switches to the platform used last time.
    function applyPreference() {
        var pref = readPref();
        if (!pref) { return; }
        document.querySelectorAll('.js-primary').forEach(function (btn) {
            var links = JSON.parse(btn.dataset.links || '{}');
            var labels = JSON.parse(btn.dataset.labels || '{}');
            if (!links[pref]) { return; }
            btn.href = links[pref];
            btn.dataset.platform = pref;
            var use = btn.querySelector('use');
            if (use) { use.setAttribute('href', '#i-' + pref); }
            var span = btn.querySelector('span');
            if (span && span.textContent !== 'Play') { span.textContent = 'Play on ' + labels[pref]; }
        });
        var preferred = document.querySelector('.platforms .platform-' + pref);
        if (preferred) {
            preferred.classList.add('is-preferred');
            var item = preferred.closest('li');
            item.parentNode.prepend(item);
        }
    }

    // A download click opens a step with ways to support and follow; its own button goes on to
    // Bandcamp. Without <dialog> support the download link works as a plain link.
    var supportDialog = document.querySelector('.support-dialog');
    function showSupport(event, slug) {
        if (!supportDialog || typeof supportDialog.showModal !== 'function') { return; }
        event.preventDefault();
        supportDialog.showModal();
        track('support_prompt', { target: slug });
    }
    if (supportDialog) {
        supportDialog.addEventListener('click', function (event) {
            if (event.target === supportDialog) { supportDialog.close(); }
            if (event.target.closest('.js-continue')) {
                setTimeout(function () { supportDialog.close(); }, 300);
            }
        });
    }

    document.addEventListener('click', function (event) {
        var el = event.target.closest('[data-event]');
        if (el) {
            if (el.dataset.event === 'listen' && el.dataset.platform) {
                writePref(el.dataset.platform);
            }
            track(el.dataset.event, el.dataset);
            if (el.dataset.event === 'download_open') {
                showSupport(event, el.dataset.target);
            }
        }
    });

    // Player that loads only when the visitor asks for it.
    document.querySelectorAll('.js-preview').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var frame = document.createElement('iframe');
            frame.src = btn.dataset.src;
            frame.height = btn.dataset.height;
            frame.title = 'Player from ' + btn.dataset.platform;
            frame.allow = 'autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture';
            frame.loading = 'eager';
            btn.replaceWith(frame);
            track('preview_play', { platform: btn.dataset.platform.toLowerCase(), target: btn.dataset.target });
        });
    });

    document.querySelectorAll('.js-share').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var url = document.querySelector('link[rel=canonical]');
            url = url ? url.href : location.href;
            track('share', { target: btn.dataset.target });
            if (navigator.share) {
                navigator.share({ title: btn.dataset.title, url: url }).catch(function () {});
            } else {
                copyText(url).then(function () { toast('Link copied'); });
            }
        });
    });

    document.querySelectorAll('.js-copy').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var source = document.querySelector(btn.dataset.copy);
            if (!source) { return; }
            copyText(source.textContent).then(function () { toast('Credit copied'); });
            track('copy_credit', { target: btn.dataset.target });
        });
    });

    var creditSelect = document.querySelector('.js-credit-select');
    if (creditSelect) {
        creditSelect.addEventListener('change', function () {
            var slug = creditSelect.value;
            document.querySelectorAll('.creator-tool .credit').forEach(function (pre) {
                pre.hidden = pre.id !== 'credit-' + slug;
            });
            var btn = document.querySelector('.js-credit-copy');
            btn.dataset.copy = '#credit-' + slug;
            btn.dataset.target = slug;
        });
    }

    // Filters and search on the home page.
    var catalog = document.getElementById('music');
    if (catalog) {
        var chips = catalog.querySelectorAll('.chip');
        var input = catalog.querySelector('.search input');
        var filter = 'all';
        var apply = function () {
            var query = input.value.trim().toLowerCase();
            var shown = 0;
            catalog.querySelectorAll('.year-group').forEach(function (group) {
                var visible = 0;
                group.querySelectorAll('.card').forEach(function (card) {
                    var ok = (filter === 'all' || (filter === 'vocals') === (card.dataset.vocals === '1'))
                        && (query === '' || card.dataset.search.indexOf(query) !== -1);
                    card.hidden = !ok;
                    if (ok) { visible++; }
                });
                group.hidden = visible === 0;
                shown += visible;
            });
            catalog.querySelector('.empty').hidden = shown !== 0;
        };
        chips.forEach(function (chip) {
            chip.addEventListener('click', function () {
                filter = chip.dataset.filter;
                chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
                apply();
            });
        });
        input.addEventListener('input', apply);
    }

    // Sticky listen bar on phones, once the main button has scrolled out of view.
    var bar = document.querySelector('.sticky-listen');
    var heroButton = document.querySelector('.hero .js-primary');
    if (bar && heroButton && 'IntersectionObserver' in window) {
        bar.hidden = false;
        new IntersectionObserver(function (entries) {
            var gone = !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0;
            bar.classList.toggle('is-visible', gone);
        }).observe(heroButton);
    }

    applyPreference();
})();
