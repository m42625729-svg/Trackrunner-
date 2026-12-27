/**
 * Input handler for TRACKRUNNER.
 * Supports Keyboard (Arrows, WASD, Space, P/Esc), Touch Swipe gestures, and On-screen Mobile Buttons.
 */

export class InputController {
    constructor(callbacks) {
        this.callbacks = callbacks;
        this.touchStartX = 0;
        this.touchStartY = 0;
        this.touchStartTime = 0;
        this.swipeHandled = false;

        this.boundKeyDown = (e) => this.#onKeyDown(e);
        this.boundTouchStart = (e) => this.#onTouchStart(e);
        this.boundTouchMove = (e) => this.#onTouchMove(e);

        window.addEventListener('keydown', this.boundKeyDown);
        window.addEventListener('touchstart', this.boundTouchStart, { passive: true });
        window.addEventListener('touchmove', this.boundTouchMove, { passive: true });

        this.#bindMobileButtons();
    }

    #bindMobileButtons() {
        const map = [
            ['btn-mobile-left', () => this.callbacks.onMoveLeft?.()],
            ['btn-mobile-right', () => this.callbacks.onMoveRight?.()],
            ['btn-mobile-jump', () => this.callbacks.onJump?.()],
            ['btn-mobile-slide', () => this.callbacks.onSlide?.()],
        ];

        for (const [id, fn] of map) {
            const el = document.getElementById(id);
            if (!el) continue;

            const trigger = (e) => {
                e.preventDefault();
                e.stopPropagation();
                fn();
            };

            el.addEventListener('pointerdown', trigger);
        }
    }

    #onKeyDown(e) {
        // Ignore key auto-repeat so holding Left/Right doesn't skip two lanes unintentionally
        if (e.repeat) return;

        const code = e.code;
        const key = e.key;

        if (code === 'ArrowLeft' || code === 'KeyA' || key === 'ArrowLeft' || key === 'a' || key === 'A') {
            if (this.callbacks.isPlaying?.()) e.preventDefault();
            this.callbacks.onMoveLeft?.();
            return;
        }

        if (code === 'ArrowRight' || code === 'KeyD' || key === 'ArrowRight' || key === 'd' || key === 'D') {
            if (this.callbacks.isPlaying?.()) e.preventDefault();
            this.callbacks.onMoveRight?.();
            return;
        }

        if (
            code === 'Space' ||
            code === 'ArrowUp' ||
            code === 'KeyW' ||
            key === ' ' ||
            key === 'ArrowUp' ||
            key === 'w' ||
            key === 'W'
        ) {
            if (this.callbacks.isPlaying?.()) {
                e.preventDefault();
                this.callbacks.onJump?.();
            }
            return;
        }

        if (code === 'ArrowDown' || code === 'KeyS' || key === 'ArrowDown' || key === 's' || key === 'S') {
            if (this.callbacks.isPlaying?.()) e.preventDefault();
            this.callbacks.onSlide?.();
            return;
        }

        if (code === 'KeyP' || code === 'Escape' || key === 'p' || key === 'P' || key === 'Escape') {
            e.preventDefault();
            this.callbacks.onPauseToggle?.(code === 'Escape' || key === 'Escape');
        }
    }

    #onTouchStart(e) {
        if (!this.callbacks.isPlaying?.()) return;
        if (e.target && e.target.closest && e.target.closest('.mobile-controls, button, .modal-card')) {
            return;
        }
        const touch = e.touches[0];
        if (!touch) return;
        this.touchStartX = touch.clientX;
        this.touchStartY = touch.clientY;
        this.touchStartTime = performance.now();
        this.swipeHandled = false;
    }

    #onTouchMove(e) {
        if (!this.callbacks.isPlaying?.() || this.swipeHandled) return;
        const touch = e.touches[0];
        if (!touch) return;

        const dx = touch.clientX - this.touchStartX;
        const dy = touch.clientY - this.touchStartY;
        const threshold = 28;

        if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;

        this.swipeHandled = true;
        if (Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0) this.callbacks.onMoveLeft?.();
            else this.callbacks.onMoveRight?.();
        } else {
            if (dy < 0) this.callbacks.onJump?.();
            else this.callbacks.onSlide?.();
        }
    }

    dispose() {
        window.removeEventListener('keydown', this.boundKeyDown);
        window.removeEventListener('touchstart', this.boundTouchStart);
        window.removeEventListener('touchmove', this.boundTouchMove);
    }
}
