function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

function initials(username) {
  return (username || "?").slice(0, 2).toUpperCase();
}

function avatarHtml(user, size = 38) {
  if (!user) return "";
  return `<span class="avatar" style="--avatar-color:${user.avatar_color || "#26417A"};width:${size}px;height:${size}px;font-size:${size * 0.4}px" title="${escapeHtml(user.username)}">${initials(user.username)}</span>`;
}

function timeAgo(isoString) {
  const seconds = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  const steps = [
    [60, "s"],
    [60, "m"],
    [24, "h"],
    [7, "d"],
    [4.345, "w"],
    [12, "mo"],
    [Infinity, "y"],
  ];
  let value = seconds;
  let unit = "s";
  for (const [factor, label] of steps) {
    if (value < factor) {
      unit = label;
      break;
    }
    value = Math.floor(value / factor);
    unit = label;
  }
  if (unit === "s" && value < 5) return "just now";
  return `${value}${unit} ago`;
}

function showToast(message, isError = false) {
  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    container.className = "toast-container position-fixed bottom-0 start-50 translate-middle-x p-3";
    document.body.appendChild(container);
  }
  const el = document.createElement("div");
  el.className = `app-toast ${isError ? "app-toast--error" : ""}`;
  el.textContent = message;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.remove(), 250);
  }, 3200);
}

function requireLoginOrRedirect() {
  if (!Auth.isLoggedIn()) {
    window.location.href = "login.html";
    return false;
  }
  return true;
}

// Renders the navbar into <div id="navbar"></div>, including the notification bell.
function renderNavbar(activePage) {
  const el = document.getElementById("navbar");
  if (!el) return;
  const user = Auth.getUser();

  el.innerHTML = `
    <nav class="navbar navbar-expand-md app-navbar">
      <div class="container-fluid px-3 px-md-4">
        <a href="dashboard.html" class="navbar-brand app-brand">
          <span class="app-brand-mark">PH</span> Project<span>Hub</span>
        </a>
        ${
          user
            ? `
          <div class="d-flex align-items-center gap-2 order-md-2">
            <div class="dropdown">
              <button class="btn btn-icon position-relative" type="button" id="bellBtn" data-bs-toggle="dropdown" aria-expanded="false">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                <span id="notifDot" class="notif-dot d-none"></span>
              </button>
              <div class="dropdown-menu dropdown-menu-end p-0 notif-panel" id="notifPanel" aria-labelledby="bellBtn">
                <div class="notif-header">Notifications</div>
                <div id="notifList" class="notif-list"><div class="text-center text-muted py-4 small">Loading…</div></div>
              </div>
            </div>
            <div class="dropdown">
              <button class="btn btn-icon-avatar" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                ${avatarHtml(user, 34)}
              </button>
              <ul class="dropdown-menu dropdown-menu-end">
                <li><span class="dropdown-item-text small text-muted">Signed in as <b>${escapeHtml(user.username)}</b></span></li>
                <li><hr class="dropdown-divider"></li>
                <li><button class="dropdown-item" id="logoutBtn">Log out</button></li>
              </ul>
            </div>
          </div>
          <div class="collapse navbar-collapse order-md-1" id="navCollapse">
            <ul class="navbar-nav me-auto">
              <li class="nav-item"><a class="nav-link ${activePage === "dashboard" ? "active" : ""}" href="dashboard.html">Projects</a></li>
            </ul>
          </div>
        `
            : `
          <div class="d-flex gap-2">
            <a href="login.html" class="btn btn-link ${activePage === "login" ? "active" : ""}">Log in</a>
            <a href="register.html" class="btn btn-app-primary btn-sm">Sign up</a>
          </div>
        `
        }
      </div>
    </nav>
  `;

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      Auth.clearSession();
      window.location.href = "login.html";
    });
  }

  if (user) {
    initNotifications();
  }
}

async function initNotifications() {
  try {
    await refreshNotifications();
  } catch (err) {
    /* silent - notifications are non-critical */
  }
  const panel = document.getElementById("notifPanel");
  if (panel) {
    panel.addEventListener("show.bs.dropdown", refreshNotifications);
  }
}

async function refreshNotifications() {
  const list = document.getElementById("notifList");
  const dot = document.getElementById("notifDot");
  if (!list) return;
  try {
    const { notifications, unreadCount } = await Api.getNotifications();
    dot.classList.toggle("d-none", unreadCount === 0);

    if (notifications.length === 0) {
      list.innerHTML = `<div class="text-center text-muted py-4 small">You're all caught up.</div>`;
      return;
    }
    list.innerHTML = notifications
      .map(
        (n) => `
      <div class="notif-item ${n.is_read ? "" : "notif-item--unread"}">
        <div class="small">${escapeHtml(n.message)}</div>
        <div class="notif-time">${timeAgo(n.created_at)}</div>
      </div>`
      )
      .join("");

    if (unreadCount > 0) {
      Api.markAllRead().catch(() => {});
    }
  } catch (err) {
    list.innerHTML = `<div class="text-center text-danger py-4 small">Couldn't load notifications.</div>`;
  }
}

// Connects to the socket server and joins this user's personal notification room.
// Call once per page after login. Returns the socket instance.
function connectSocket() {
  const user = Auth.getUser();
  if (!user || typeof io === "undefined") return null;
  const socket = io(SOCKET_URL, { transports: ["websocket", "polling"] });
  socket.on("connect", () => {
    socket.emit("join_user", user.id);
  });
  socket.on("notification", (payload) => {
    showToast(payload.message);
    refreshNotifications();
  });
  return socket;
}
