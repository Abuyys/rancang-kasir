// =========================
// Toast Notification System
// =========================
window.Toast = (function () {
  let container = null;

  function getContainer() {
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    return container;
  }

  const icons = {
    success: () => (window.icon ? window.icon('confirm') : ''),
    error:   () => (window.icon ? window.icon('error') : ''),
    warning: () => (window.icon ? window.icon('alert') : ''),
    info:    () => (window.icon ? window.icon('document') : ''),
  };

  const titles = { success: 'Berhasil', error: 'Gagal', warning: 'Perhatian', info: 'Info' };

  function show(type, message, options = {}) {
    const duration = options.duration ?? 4500;
    const title    = options.title ?? titles[type] ?? '';

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `
      <div class="toast-icon">${(icons[type] || icons.info)()}</div>
      <div class="toast-content">
        ${title ? `<div class="toast-title">${title}</div>` : ''}
        <div class="toast-msg">${message}</div>
      </div>
      <button class="toast-close" aria-label="Tutup">${window.icon ? window.icon('close') : '&times;'}</button>
      <div class="toast-progress" style="animation-duration:${duration}ms"></div>
    `;

    function dismiss() {
      toast.classList.add('toast-hiding');
      toast.addEventListener('animationend', () => toast.remove(), { once: true });
    }

    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    setTimeout(dismiss, duration);

    getContainer().appendChild(toast);
    return { dismiss };
  }

  return {
    success: (msg, opts) => show('success', msg, opts),
    error:   (msg, opts) => show('error', msg, opts),
    warning: (msg, opts) => show('warning', msg, opts),
    info:    (msg, opts) => show('info', msg, opts),
  };
})();

// =========================
// Button Loading State
// =========================
function setButtonLoading(btn, loading) {
  if (!btn) return;
  if (loading) {
    btn.dataset.originalText = btn.innerHTML;
    btn.classList.add('btn-loading');
    btn.disabled = true;
    btn.innerHTML = `<span class="btn-text">${btn.innerHTML}</span>`;
  } else {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
    if (btn.dataset.originalText) {
      btn.innerHTML = btn.dataset.originalText;
      delete btn.dataset.originalText;
    }
  }
}

// =========================
// Sidebar Toggle
// =========================
document.addEventListener('DOMContentLoaded', () => {
  const sidebarToggle = document.getElementById('sidebarToggle');
  const sidebar = document.getElementById('sidebar');
  const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');

  function isMobile() {
    return window.innerWidth <= 768;
  }

  function openMobileSidebar() {
    if (sidebar) sidebar.classList.add('sidebar-mobile-open');
    if (sidebarBackdrop) sidebarBackdrop.classList.add('active');
    if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', 'true');
    document.body.classList.add('no-scroll');
    if (sidebarCloseBtn) sidebarCloseBtn.focus();
  }

  function closeMobileSidebar() {
    const wasOpen = sidebar && sidebar.classList.contains('sidebar-mobile-open');
    if (sidebar) sidebar.classList.remove('sidebar-mobile-open');
    if (sidebarBackdrop) sidebarBackdrop.classList.remove('active');
    if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('no-scroll');
    if (wasOpen && sidebarToggle) sidebarToggle.focus();
  }

  function toggleSidebar() {
    if (isMobile()) {
      if (sidebar && sidebar.classList.contains('sidebar-mobile-open')) {
        closeMobileSidebar();
      } else {
        openMobileSidebar();
      }
    } else if (sidebar) {
      const collapsed = sidebar.classList.toggle('sidebar-collapsed');
      if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
    }
  }

  if (sidebarToggle) {
    sidebarToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidebar();
    });
  }

  if (sidebarCloseBtn) {
    sidebarCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMobileSidebar();
    });
  }

  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', () => {
      closeMobileSidebar();
    });
  }

  // Close mobile sidebar on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isMobile() && sidebar && sidebar.classList.contains('sidebar-mobile-open')) {
      closeMobileSidebar();
    }
  });

  // Navigation links handling (Active link & Auto-close on mobile)
  const currentPath = window.location.pathname;
  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    const href = link.getAttribute('href');
    const isExact = href === currentPath;
    const isSub = href !== '/dashboard' && currentPath.startsWith(href + '/');
    if (isExact || isSub) {
      link.classList.add('active');
      link.setAttribute('aria-current', 'page');
    }
    link.addEventListener('click', () => {
      if (isMobile()) {
        closeMobileSidebar();
      }
    });
  });

  // Handle window resize cleanly
  window.addEventListener('resize', () => {
    if (!isMobile()) {
      closeMobileSidebar();
    }
  });

  // =========================
  // Form Submit — Button Loading State
  // =========================
  document.querySelectorAll('form').forEach(form => {
    // Skip forms that are just logout or delete confirm (no loading needed)
    if (form.classList.contains('no-loading')) return;

    form.addEventListener('submit', function (e) {
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn && !submitBtn.classList.contains('no-loading')) {
        // Small delay so validation can still cancel submission
        setTimeout(() => {
          if (!e.defaultPrevented) {
            setButtonLoading(submitBtn, true);
          }
        }, 0);
      }
    });
  });

  // Convert server-side alerts into toasts & auto-dismiss (keep dynamic #js-alert and persistent banners)
  const alerts = document.querySelectorAll('.alert');
  alerts.forEach(alert => {
    if (alert.id === 'js-alert' || alert.hasAttribute('data-keep-alert')) return;
    const isSuccess = alert.classList.contains('alert-success');
    const isError   = alert.classList.contains('alert-error');
    const isWarning = alert.classList.contains('alert-warning');
    const msg = alert.textContent.trim();
    if (!msg) return;

    if (isSuccess) Toast.success(msg);
    else if (isError) Toast.error(msg, { duration: 6000 });
    else if (isWarning) Toast.warning(msg);
    else Toast.info(msg);

    // Hide the original alert element gracefully
    alert.style.transition = 'opacity 0.3s, max-height 0.3s';
    alert.style.opacity = '0';
    alert.style.maxHeight = '0';
    alert.style.overflow = 'hidden';
    alert.style.marginBottom = '0';
    setTimeout(() => alert.remove(), 350);
  });

  // =========================
  // Theme Switcher (Dark / Light Mode)
  // =========================
  const themeToggleBtn = document.getElementById('themeToggleBtn');

  function updateThemeUI(theme) {
    if (!themeToggleBtn) return;
    const isDark = theme === 'dark';
    themeToggleBtn.setAttribute('aria-checked', String(isDark));
    const label = isDark ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap';
    themeToggleBtn.setAttribute('title', `${label} (Alt + T)`);
    themeToggleBtn.setAttribute('aria-label', label);
  }

  function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    
    document.documentElement.setAttribute('data-theme', newTheme);
    try {
      localStorage.setItem('minipos_theme', newTheme);
    } catch (e) {}
    
    updateThemeUI(newTheme);
  }

  // Initialize UI based on current active theme
  const initialTheme = document.documentElement.getAttribute('data-theme') || 'light';
  updateThemeUI(initialTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', toggleTheme);
  }

  // Keyboard shortcut: Alt + T to toggle theme anywhere
  document.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 't' || e.key === 'T')) {
      e.preventDefault();
      toggleTheme();
    }
  });

  // Listen to OS system theme changes if user hasn't explicitly saved a preference
  if (window.matchMedia) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('svg').forEach(s => {
        if (typeof s.pauseAnimations === 'function') s.pauseAnimations();
      });
    }
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      const savedTheme = localStorage.getItem('minipos_theme');
      if (!savedTheme) {
        const systemTheme = e.matches ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', systemTheme);
        updateThemeUI(systemTheme);
      }
    });
  }
});

