const Auth = {
  getToken() {
    return localStorage.getItem("token");
  },
  getUser() {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  },
  setSession(token, user) {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
  },
  clearSession() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
  },
  isLoggedIn() {
    return !!this.getToken();
  },
};

async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = Auth.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error("Can't reach the server. Is the backend running?");
  }

  let data = {};
  try {
    data = await response.json();
  } catch (err) {
    /* no body */
  }

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

const Api = {
  register: (username, email, password) =>
    apiRequest("/auth/register", { method: "POST", body: { username, email, password } }),
  login: (username, password) => apiRequest("/auth/login", { method: "POST", body: { username, password } }),
  searchUsers: (q) => apiRequest(`/auth/search-users?q=${encodeURIComponent(q)}`),

  getProjects: () => apiRequest("/projects"),
  createProject: (name, description) => apiRequest("/projects", { method: "POST", body: { name, description } }),
  getProject: (id) => apiRequest(`/projects/${id}`),
  deleteProject: (id) => apiRequest(`/projects/${id}`, { method: "DELETE" }),
  addMember: (id, username) => apiRequest(`/projects/${id}/members`, { method: "POST", body: { username } }),

  createColumn: (projectId, name) => apiRequest(`/projects/${projectId}/columns`, { method: "POST", body: { name } }),
  deleteColumn: (id) => apiRequest(`/columns/${id}`, { method: "DELETE" }),

  createTask: (projectId, task) => apiRequest(`/projects/${projectId}/tasks`, { method: "POST", body: task }),
  updateTask: (id, updates) => apiRequest(`/tasks/${id}`, { method: "PUT", body: updates }),
  moveTask: (id, column_id, newIndex) => apiRequest(`/tasks/${id}/move`, { method: "PUT", body: { column_id, newIndex } }),
  deleteTask: (id) => apiRequest(`/tasks/${id}`, { method: "DELETE" }),

  getComments: (taskId) => apiRequest(`/tasks/${taskId}/comments`),
  addComment: (taskId, content) => apiRequest(`/tasks/${taskId}/comments`, { method: "POST", body: { content } }),

  getNotifications: () => apiRequest("/notifications"),
  markAllRead: () => apiRequest("/notifications/read-all", { method: "PUT" }),
};
