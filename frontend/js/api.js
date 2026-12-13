/**
 * REST API client for SHADOW ESCAPE - THE FORBIDDEN WORLD
 */
const API = (() => {
  const TOKEN_KEY = "shadow_escape_token";

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }

  async function request(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(path, {
      ...options,
      headers,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.detail || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  return {
    getToken,
    setToken,
    register: (payload) => request("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
    login: (payload) => request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
    guestLogin: () => request("/api/auth/guest", { method: "POST" }),
    upgradeGuest: (payload) => request("/api/auth/upgrade-guest", { method: "POST", body: JSON.stringify(payload) }),
    getMe: () => request("/api/me"),
    updateProfile: (payload) => request("/api/profile", { method: "PATCH", body: JSON.stringify(payload) }),
    getLevels: () => request("/api/levels"),
    saveProgress: (payload) => request("/api/progress/save", { method: "POST", body: JSON.stringify(payload) }),
    completeLevel: (payload) => request("/api/progress/complete-level", { method: "POST", body: JSON.stringify(payload) }),
    recordEvent: (payload) => request("/api/progress/record-event", { method: "POST", body: JSON.stringify(payload) }),
    getAchievements: () => request("/api/achievements"),
    getRewards: () => request("/api/rewards"),
    getLeaderboard: (scope = "global", levelNumber = "") => {
      const params = new URLSearchParams({ scope });
      if (levelNumber) params.set("level_number", levelNumber);
      return request(`/api/leaderboard?${params.toString()}`);
    },
  };
})();
