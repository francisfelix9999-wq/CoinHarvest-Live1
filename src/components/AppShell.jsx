import React from "react";

export const TABS = [
  { id: "play", label: "Play", icon: "▶" },
  { id: "leaderboard", label: "Leaderboard", icon: "🏆" },
  { id: "rewards", label: "Rewards", icon: "🎁" },
  { id: "profile", label: "Profile", icon: "👤" },
];

const fmt = (n) => Number(n || 0).toLocaleString("en-US");

export default function AppShell({
  appName = "CoinHarvest",
  points = 0,
  streak = 0,
  user = {},
  activeTab,
  onTabChange,
  children,
}) {
  const initial = (user.name || "Player").trim().charAt(0).toUpperCase();

  return (
    <div style={styles.root}>
      <header style={styles.topBar}>
        <div style={styles.brand}>
          <div style={styles.appIcon} aria-hidden="true">🌾</div>
          <span style={styles.appName}>{appName}</span>
        </div>

        <div style={styles.right}>
          <div style={styles.streakPill} aria-label={`${streak} day streak`}>
            🔥 {streak}
          </div>
          <div style={styles.pointsPill} aria-label={`${fmt(points)} points`}>
            🪙 {fmt(points)}
          </div>
          {user.photoUrl ? (
            <img src={user.photoUrl} alt="" style={styles.avatarImg} />
          ) : (
            <div style={styles.avatar} aria-hidden="true">{initial}</div>
          )}
        </div>
      </header>

      <main style={styles.content}>{children}</main>

      <nav style={styles.nav} aria-label="Main">
        {TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange?.(tab.id)}
              aria-current={active ? "page" : undefined}
              style={{ ...styles.tab, ...(active ? styles.tabActive : null) }}
            >
              <span style={styles.tabIcon} aria-hidden="true">{tab.icon}</span>
              <span style={styles.tabLabel}>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

const styles = {
  root: {
    minHeight: "100dvh",
    background: "#0f1115",
    color: "#f4f5f7",
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  },
  topBar: {
    position: "sticky",
    top: 0,
    zIndex: 20,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "calc(env(safe-area-inset-top, 0px) + 10px) 14px 10px",
    background: "rgba(15,17,21,0.92)",
    backdropFilter: "blur(8px)",
    borderBottom: "1px solid #1f232b",
  },
  brand: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 },
  appIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    background: "#f5b942",
    display: "grid",
    placeItems: "center",
    fontSize: 16,
    flexShrink: 0,
  },
  appName: {
    fontSize: 15,
    fontWeight: 700,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  right: { display: "flex", alignItems: "center", gap: 6, flexShrink: 0 },
  streakPill: {
    height: 28,
    padding: "0 9px",
    borderRadius: 999,
    background: "#2a1f12",
    color: "#ffb454",
    fontSize: 12,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
  },
  pointsPill: {
    height: 28,
    padding: "0 10px",
    borderRadius: 999,
    background: "#f5b942",
    color: "#1a1306",
    fontSize: 12,
    fontWeight: 800,
    display: "flex",
    alignItems: "center",
    fontVariantNumeric: "tabular-nums",
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: "50%",
    background: "#2b3140",
    color: "#f4f5f7",
    display: "grid",
    placeItems: "center",
    fontSize: 13,
    fontWeight: 700,
  },
  avatarImg: {
    width: 30,
    height: 30,
    borderRadius: "50%",
    objectFit: "cover",
  },
  content: {
    // Leaves room so the last card is never hidden behind the bottom nav.
    padding: "14px 14px calc(env(safe-area-inset-bottom, 0px) + 96px)",
    maxWidth: 640,
    margin: "0 auto",
  },
  nav: {
    position: "fixed",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 30,
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    padding: "6px 6px calc(env(safe-area-inset-bottom, 0px) + 6px)",
    background: "rgba(17,19,24,0.96)",
    backdropFilter: "blur(8px)",
    borderTop: "1px solid #1f232b",
  },
  tab: {
    appearance: "none",
    border: "none",
    background: "transparent",
    color: "#8a92a3",
    padding: "6px 2px",
    borderRadius: 12,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 2,
    cursor: "pointer",
    minHeight: 48,
  },
  tabActive: {
    color: "#f5b942",
    background: "#1d1f26",
  },
  tabIcon: { fontSize: 16, lineHeight: 1 },
  tabLabel: { fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" },
};
