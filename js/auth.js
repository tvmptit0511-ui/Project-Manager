/* ==========================================================
   AUTH.JS — Authentication guard + Page transition + Toast
   ========================================================== */

// ── Page Transition Engine ────────────────────────────────
(function () {
  document.addEventListener("click", function (e) {
    const a = e.target.closest("a[href]");
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto")) return;
    e.preventDefault();
    document.body.classList.add("page-leaving");
    setTimeout(() => { window.location.href = href; }, 220);
  });

  // Dùng chung cho mọi điều hướng JS để có hiệu ứng fade
  window._navigateTo = function (url) {
    document.body.classList.add("page-leaving");
    setTimeout(() => { window.location.assign(url); }, 220);
  };

  document.addEventListener("DOMContentLoaded", function () {
    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", function (e) {
        e.preventDefault();
        localStorage.removeItem("currentUser");
        window._navigateTo("login.html");
      });
    }
  });
})();

// ── Auth Guard ────────────────────────────────────────────
(function () {
  const PUBLIC_PAGES = ["login.html", "register.html", "index.html", ""];
  const currentPage  = window.location.pathname.split("/").pop();
  const isPublic     = PUBLIC_PAGES.some(p => currentPage === p || currentPage === "");
  const currentUser  = JSON.parse(localStorage.getItem("currentUser"));

  if (!isPublic && !currentUser) {
    sessionStorage.setItem("redirectAfterLogin", window.location.href);
    document.body.classList.add("page-leaving");
    setTimeout(() => { window.location.assign("login.html"); }, 220);
  }

  if (isPublic && currentUser && currentPage !== "register.html") {
    document.body.classList.add("page-leaving");
    setTimeout(() => { window.location.assign("project-manager.html"); }, 220);
  }
})();

// ── Shared Toast Notification ─────────────────────────────
// Tất cả các trang đều load auth.js trước → dùng window.showToast() trực tiếp,
// không cần định nghĩa lại toast ở từng file.
window.showToast = function (message, type = "error") {
  const existing = document.getElementById("toastNotification");
  if (existing) existing.remove();

  const icons = {
    error:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    info:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };

  const colors = {
    error:   { bg:"#fff5f5", border:"#ffc9c9", icon:"#fa5252", bar:"#fa5252", text:"#c92a2a" },
    success: { bg:"#f0fff4", border:"#b2f2bb", icon:"#40c057", bar:"#40c057", text:"#2f9e44" },
    warning: { bg:"#fff9db", border:"#ffec99", icon:"#fab005", bar:"#fab005", text:"#e67700" },
    info:    { bg:"#e7f5ff", border:"#a5d8ff", icon:"#1971c2", bar:"#1971c2", text:"#1864ab" },
  };

  const c     = colors[type] || colors.error;
  const toast = document.createElement("div");
  toast.id    = "toastNotification";

  toast.innerHTML =
    '<div class="toast-icon">' + (icons[type] || icons.error) + '</div>' +
    '<span class="toast-message">' + message + '</span>' +
    '<button class="toast-close" onclick="this.closest(\'#toastNotification\').remove()">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="14" height="14">' +
        '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>' +
      '</svg></button>' +
    '<div class="toast-bar"></div>';

  Object.assign(toast.style, {
    position:"fixed", top:"22px", right:"22px", zIndex:"99999",
    display:"flex", alignItems:"center", gap:"12px",
    background:c.bg, border:"1px solid " + c.border, borderLeft:"4px solid " + c.icon,
    borderRadius:"10px", padding:"14px 16px 18px",
    minWidth:"300px", maxWidth:"420px",
    boxShadow:"0 8px 32px rgba(0,0,0,.10), 0 2px 8px rgba(0,0,0,.06)",
    fontFamily:"'Inter', sans-serif",
    animation:"toastSlideIn 0.35s cubic-bezier(.21,1.02,.73,1) forwards",
    overflow:"hidden",
  });
  Object.assign(toast.querySelector(".toast-icon").style,    { width:"22px", height:"22px", flexShrink:"0", color:c.icon });
  toast.querySelector(".toast-icon svg").style.cssText = "width:22px;height:22px;";
  Object.assign(toast.querySelector(".toast-message").style, { flex:"1", fontSize:"14px", fontWeight:"500", color:c.text, lineHeight:"1.4" });
  Object.assign(toast.querySelector(".toast-close").style,   { background:"none", border:"none", cursor:"pointer", padding:"2px", color:"#aaa", flexShrink:"0", display:"flex", alignItems:"center" });
  Object.assign(toast.querySelector(".toast-bar").style,     { position:"absolute", bottom:"0", left:"0", height:"3px", width:"100%", background:c.bar, borderRadius:"0 0 10px 10px", transformOrigin:"left", animation:"toastBarShrink 3.5s linear forwards" });

  document.body.appendChild(toast);

  const timer = setTimeout(() => {
    toast.style.animation = "toastSlideOut 0.3s ease forwards";
    setTimeout(() => toast.remove(), 300);
  }, 3500);

  toast.addEventListener("mouseenter", () => clearTimeout(timer));
};