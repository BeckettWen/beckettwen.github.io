(() => {
    const clockButton = document.getElementById('nav-clock');
    let use12HourTime = true;

    function updateClock() {
        const now = new Date();
        clockButton.textContent = now.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            hour12: use12HourTime
        });
        clockButton.title = `${now.toLocaleDateString([], { dateStyle: 'full' })} — local time. Click to switch time format.`;
        clockButton.setAttribute('aria-label', `Local time: ${clockButton.textContent}. Switch to ${use12HourTime ? '24' : '12'}-hour time`);
    }

    if (clockButton) {
        clockButton.addEventListener('click', () => {
            use12HourTime = !use12HourTime;
            updateClock();
        });
        updateClock();
        setInterval(updateClock, 1000);
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let openingTile = false;

    // Clear neighboring tiles quickly, then let the selected tile slide away.
    window.transitionTileOpen = async (tile) => {
        if (!tile || reducedMotion.matches || typeof tile.animate !== 'function') {
            return () => {};
        }

        const container = tile.closest('.start-screen, .archive-page');
        const visibleTiles = container ? [...container.querySelectorAll('.hero, .newsroom-card')] : [];
        const targets = [tile, ...visibleTiles.filter((element) => {
            if (element === tile || element.classList.contains('metro-pending')) return false;
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
                rect.top < window.innerHeight && rect.left < window.innerWidth;
        })];

        const animations = targets.map((element) => {
            const selected = element === tile;
            element.classList.add('tile-slide-out');
            return element.animate([
                { transform: 'translateX(0)', opacity: 1 },
                { transform: `translateX(${selected ? -96 : -48}px)`, opacity: 0 }
            ], {
                duration: selected ? 1000 : 320,
                delay: selected ? 80 : 0,
                easing: selected ? 'cubic-bezier(0.2, 0.7, 0.3, 1)' : 'cubic-bezier(0.4, 0, 0.2, 1)',
                fill: 'both'
            });
        });

        const cancelForReducedMotion = () => {
            if (reducedMotion.matches) animations.forEach((animation) => animation.cancel());
        };
        reducedMotion.addEventListener('change', cancelForReducedMotion);

        try {
            await Promise.all(animations.map((animation) => animation.finished));
        } catch {
            // A cancelled animation must not prevent opening the post.
        } finally {
            reducedMotion.removeEventListener('change', cancelForReducedMotion);
        }

        return () => {
            animations.forEach((animation) => animation.cancel());
            targets.forEach((element) => element.classList.remove('tile-slide-out'));
        };
    };

    window.openPostTile = async (path, tile) => {
        if (openingTile || !path) return;
        openingTile = true;
        try {
            await window.readFullPost(path, tile);
        } catch (error) {
            console.error(error);
        } finally {
            openingTile = false;
        }
    };

    // Apply the same slide-out to the All posts shortcut, preserving new-tab clicks.
    document.addEventListener('click', async (event) => {
        const tile = event.target.closest('[data-tile-navigation]');
        if (!tile || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (openingTile) return;
        openingTile = true;
        const restoreTile = await window.transitionTileOpen(tile);
        try {
            window.location.assign(tile.href);
        } catch (error) {
            restoreTile();
            openingTile = false;
            console.error(error);
        }
    });

    // Reveal tile groups when they enter the viewport, not while off screen.
    if (!('IntersectionObserver' in window)) return;

    const selector = '.newsroom-header h2, .newsroom-card';
    const observed = new WeakSet();
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.remove('metro-pending');
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.05 });

    function prepareReveals() {
        document.querySelectorAll(selector).forEach((element) => {
            if (observed.has(element) || reducedMotion.matches) return;
            observed.add(element);
            element.classList.add('metro-pending');
            observer.observe(element);
        });
    }

    prepareReveals();
    new MutationObserver(prepareReveals).observe(document.querySelector('main'), {
        childList: true,
        subtree: true
    });

    reducedMotion.addEventListener('change', () => {
        if (!reducedMotion.matches) return;
        document.querySelectorAll('.metro-pending').forEach((element) => {
            element.classList.remove('metro-pending');
        });
        observer.disconnect();
    });
})();
