(() => {
    const icons = {
        search: '<circle cx="10" cy="10" r="6"></circle><path d="m15 15 6 6"></path>',
        home: '<path d="m3 11 9-8 9 8v10h-6v-7H9v7H3Z"></path>',
        archive: '<path d="M3 4h18v5H3zM5 9v12h14V9M9 13h6"></path>',
        share: '<circle cx="5" cy="12" r="3"></circle><circle cx="19" cy="5" r="3"></circle><circle cx="19" cy="19" r="3"></circle><path d="m8 10 8-4M8 14l8 4"></path>',
        settings: '<path d="M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6"></path>',
        close: '<path d="m6 6 12 12M6 18 18 6"></path>'
    };
    const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">${icons[name]}</svg>`;

    const edge = document.createElement('div');
    edge.className = 'charms-edge';
    edge.setAttribute('aria-hidden', 'true');

    const shell = document.createElement('div');
    shell.id = 'charms-shell';
    shell.className = 'charms-shell';
    shell.hidden = true;
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-label', 'Quick operations');
    shell.innerHTML = `
        <button type="button" class="charms-backdrop" tabindex="-1" aria-label="Close quick operations"></button>
        <div class="charms-panel" id="charms-panel" hidden></div>
        <nav class="charms-bar" aria-label="Quick operations">
            ${['search', 'home', 'archive', 'share', 'settings'].map((name) => `
                <button type="button" class="charms-action" data-action="${name}">
                    ${icon(name)}<span>${name[0].toUpperCase() + name.slice(1)}</span>
                </button>`).join('')}
            <button type="button" class="charms-close" aria-label="Close quick operations">${icon('close')}</button>
        </nav>`;
    document.body.append(edge, shell);

    const panel = shell.querySelector('.charms-panel');
    let postsPromise;
    let gestureStart = null;
    let previousFocus = null;
    let closingPromise = null;
    let closingAnimations = [];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function closePanel() {
        panel.hidden = true;
        panel.getAnimations?.().forEach((animation) => animation.cancel());
        shell.querySelectorAll('.charms-action').forEach((button) => {
            button.classList.remove('is-active');
            if (button.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', 'false');
        });
    }

    function closeCharms() {
        if (shell.hidden) return Promise.resolve();
        if (closingPromise) return closingPromise;
        shell.classList.add('charms-closing');
        closingPromise = (async () => {
            try {
                if (!reducedMotion.matches && typeof panel.animate === 'function') {
                    const theme = getComputedStyle(document.documentElement);
                    const timing = {
                        duration: parseFloat(theme.getPropertyValue('--metro-duration')) || 1000,
                        easing: theme.getPropertyValue('--metro-ease').trim() || 'ease-out',
                        fill: 'forwards'
                    };
                    const exits = [
                        [shell.querySelector('.charms-bar'), 'translateY(-100%)'],
                        [shell.querySelector('.charms-backdrop'), 'none']
                    ];
                    if (!panel.hidden) exits.push([panel, 'translateX(64px)']);
                    closingAnimations = exits.map(([element, transform]) => {
                        const style = getComputedStyle(element);
                        return element.animate([
                            { opacity: style.opacity, transform: style.transform },
                            { opacity: 0, transform }
                        ], timing);
                    });
                    await Promise.allSettled(closingAnimations.map((animation) => animation.finished));
                }
            } finally {
                shell.hidden = true;
                closePanel();
                closingAnimations.forEach((animation) => animation.cancel());
                closingAnimations = [];
                shell.classList.remove('charms-closing');
                document.body.classList.remove('charms-open');
                gestureStart = null;
                if (previousFocus?.isConnected) previousFocus.focus();
            }
        })().finally(() => { closingPromise = null; });
        return closingPromise;
    }

    function openPanel(title) {
        panel.hidden = false;
        panel.innerHTML = `<div class="charms-panel-heading"><button type="button" class="charms-panel-back" aria-label="Back to quick operations">←</button><h2></h2></div><div class="charms-panel-content"></div>`;
        panel.querySelector('h2').textContent = title;
        shell.querySelectorAll('.charms-action').forEach((button) => {
            const active = button.dataset.action === title.toLowerCase();
            button.classList.toggle('is-active', active);
            if (button.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', String(active));
        });
        panel.getAnimations?.().forEach((animation) => animation.cancel());
        if (!reducedMotion.matches && typeof panel.animate === 'function') {
            const theme = getComputedStyle(document.documentElement);
            panel.animate([
                { opacity: 0, transform: 'translateX(64px)' },
                { opacity: 1, transform: 'translateX(0)' }
            ], {
                duration: parseFloat(theme.getPropertyValue('--metro-duration')) || 1000,
                easing: theme.getPropertyValue('--metro-ease').trim() || 'ease-out'
            });
        }
        panel.querySelector('.charms-panel-back').addEventListener('click', () => {
            closePanel();
            shell.querySelector(`[data-action="${title.toLowerCase()}"]`).focus();
        });
        return panel.querySelector('.charms-panel-content');
    }

    function openSearch() {
        const content = openPanel('Search');
        content.innerHTML = '<label for="charms-query">Search all posts</label><input id="charms-query" type="search" placeholder="Title or keyword" autocomplete="off"><p class="charms-search-status" role="status">Type a title or keyword.</p><div class="charms-results"></div>';
        const input = content.querySelector('input');
        const status = content.querySelector('.charms-search-status');
        const results = content.querySelector('.charms-results');
        input.addEventListener('input', async () => {
            if (!postsPromise) {
                postsPromise = fetch('posts.json').then((response) => {
                    if (!response.ok) throw new Error('Unable to load posts');
                    return response.json();
                }).catch((error) => {
                    postsPromise = undefined;
                    throw error;
                });
            }
            try {
                const posts = await postsPromise;
                if (!panel.contains(input)) return;
                const query = input.value.trim().toLowerCase();
                const matches = query ? posts.filter((post) => `${post.title} ${post.description}`.toLowerCase().includes(query)) : [];
                results.replaceChildren();
                status.textContent = !query ? 'Type a title or keyword.' : `${matches.length} ${matches.length === 1 ? 'post' : 'posts'} found.`;
                matches.forEach((post) => {
                    const link = document.createElement('a');
                    link.className = 'charms-result';
                    link.href = post.contentPath;
                    const title = document.createElement('span');
                    title.textContent = post.title;
                    const description = document.createElement('small');
                    description.textContent = post.description;
                    link.append(title, description);
                    link.addEventListener('click', async (event) => {
                        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        await closeCharms();
                        window.openPostTile(post.contentPath, null);
                    });
                    results.appendChild(link);
                });
            } catch {
                status.textContent = 'Search is unavailable. Please try again.';
            }
        });
        input.focus();
    }

    function openSettings() {
        const content = openPanel('Settings');
        content.innerHTML = '<p>Quick preferences</p><button type="button" class="charms-setting live-tile-setting"></button><button type="button" class="charms-setting clock-setting">Switch 12 / 24-hour clock</button>';
        const liveTiles = content.querySelector('.live-tile-setting');
        function updateLiveTileButton() {
            const paused = document.body.classList.contains('live-tiles-paused');
            liveTiles.textContent = paused ? 'Resume live tiles' : 'Pause live tiles';
            liveTiles.setAttribute('aria-pressed', String(paused));
        }
        liveTiles.addEventListener('click', () => {
            document.body.classList.toggle('live-tiles-paused');
            updateLiveTileButton();
        });
        updateLiveTileButton();
        content.querySelector('.clock-setting').addEventListener('click', () => {
            document.getElementById('nav-clock')?.click();
        });
        liveTiles.focus();
    }

    async function sharePage() {
        if (navigator.share) {
            try {
                await navigator.share({ title: document.title, url: window.location.href });
                return;
            } catch (error) {
                if (error.name === 'AbortError') return;
            }
        }
        const content = openPanel('Share');
        content.innerHTML = '<label for="charms-share-url">Page link</label><input id="charms-share-url" readonly><button type="button" class="charms-setting">Copy link</button><p role="status"></p>';
        const input = content.querySelector('input');
        input.value = window.location.href;
        content.querySelector('button').addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(input.value);
                content.querySelector('[role="status"]').textContent = 'Link copied.';
            } catch {
                input.focus();
                input.select();
                content.querySelector('[role="status"]').textContent = 'Select and copy the link above.';
            }
        });
        input.focus();
    }

    function openCharms() {
        if (!shell.hidden || closingPromise) return;
        previousFocus = document.activeElement;
        shell.hidden = false;
        document.body.classList.add('charms-open');
        gestureStart = null;
        shell.querySelector('[data-action="search"]').focus();
    }

    // Mouse movement or a downward touch swipe opens the right-edge bar.
    edge.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') {
            gestureStart = { x: event.clientX, y: event.clientY };
        }
    });
    edge.addEventListener('pointerdown', (event) => {
        gestureStart = { x: event.clientX, y: event.clientY };
        edge.setPointerCapture(event.pointerId);
    });
    edge.addEventListener('pointermove', (event) => {
        if (!gestureStart || !shell.hidden) return;
        const distanceDown = event.clientY - gestureStart.y;
        const distanceAcross = Math.abs(event.clientX - gestureStart.x);
        if (distanceDown >= 70 && distanceAcross <= 48) openCharms();
        if (distanceDown < -20 || distanceAcross > 48) {
            gestureStart = { x: event.clientX, y: event.clientY };
        }
    });
    edge.addEventListener('pointerleave', (event) => {
        if (!edge.hasPointerCapture(event.pointerId)) gestureStart = null;
    });
    edge.addEventListener('pointerup', () => { gestureStart = null; });
    edge.addEventListener('pointercancel', () => { gestureStart = null; });

    // Keyboard access without a visible edge indicator.
    document.addEventListener('keydown', (event) => {
        if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyC') {
            event.preventDefault();
            if (shell.hidden) openCharms();
            else closeCharms();
        }
    });
    reducedMotion.addEventListener('change', () => {
        if (reducedMotion.matches) {
            panel.getAnimations?.().forEach((animation) => animation.cancel());
            closingAnimations.forEach((animation) => animation.cancel());
        }
    });
    shell.querySelector('.charms-backdrop').addEventListener('click', closeCharms);
    shell.querySelector('.charms-close').addEventListener('click', closeCharms);
    shell.querySelectorAll('.charms-action').forEach((button) => {
        if (['search', 'share', 'settings'].includes(button.dataset.action)) {
            button.setAttribute('aria-controls', 'charms-panel');
            button.setAttribute('aria-expanded', 'false');
        }
        button.addEventListener('click', () => {
            if (closingPromise) return;
            const action = button.dataset.action;
            if (action === 'search') openSearch();
            if (action === 'settings') openSettings();
            if (action === 'share') sharePage();
            if (action === 'home') window.location.assign('index.html');
            if (action === 'archive') window.location.assign('archive.html');
        });
    });
    shell.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeCharms();
        }
        if (event.key !== 'Tab') return;
        const controls = [...shell.querySelectorAll('button, input, a')].filter((element) => element.tabIndex >= 0 && !element.closest('[hidden]'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });
})();
