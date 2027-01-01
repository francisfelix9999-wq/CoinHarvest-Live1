import { useEffect, useState } from "react";
import AppShell from "./components/AppShell";

// Temporary placeholders until each tab is built.
const PlayTab = () => <p>Play</p>;
const LeaderboardTab = () => <p>Leaderboard</p>;
const RewardsTab = () => <p>Rewards</p>;
const ProfileTab = () => <p>Profile</p>;

// Set this to your Render backend URL, e.g. "https://coinharvest-live1-1.onrender.com"
const API_BASE = import.meta.env.VITE_API_URL ?? "";

export default function App() {
  const [tab, setTab] = useState("play");
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");

  const tg = window.Telegram?.WebApp;
  const tgUser = tg?.initDataUnsafe?.user ?? { first_name: "Player" };

  useEffect(() => {
    tg?.ready?.();
    tg?.expand?.();

    fetch(`${API_BASE}/v1/airdrop/me`, {
      headers: { Authorization: `tma ${tg?.initData ?? ""}` },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Sign-in failed");
        setMe(data);
      })
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <p style={{ padding: 16, color: "#ff8a8a" }}>{error}</p>;
  if (!me) return <p style={{ padding: 16 }}>Loading…</p>;

  return (
    <AppShell
      points={me.user.points}
      streak={me.user.streak}
      user={{ name: tgUser.first_name, photoUrl: tgUser.photo_url }}
      activeTab={tab}
      onTabChange={setTab}
    >
      {tab === "play" && <PlayTab />}
      {tab === "leaderboard" && <LeaderboardTab />}
      {tab === "rewards" && <RewardsTab />}
      {tab === "profile" && <ProfileTab />}
    </AppShell>
  );
}
