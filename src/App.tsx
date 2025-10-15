import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const supabase = createClient(supabaseUrl, supabaseKey);

type Role = "admin" | "user";

interface User {
  id: number;
  username: string;
  password: string;
  role: Role;
  name?: string;
  spz?: string;
  priority?: boolean;
}

interface Reservation {
  id: number;
  place: number;
  time_slot: string;
  userId: number;
  date: string;
}

const times = ["7-13", "13-00"] as const;
const days = ["Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek"] as const;
const places = [1, 2, 3, 4, 5, 6];

function getWeekDates(weekOffset: number) {
  const start = new Date();
  const day = start.getDay();
  const diff = start.getDate() - day + (day === 0 ? -6 : 1) + weekOffset * 7;
  const monday = new Date(start.setDate(diff));
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function getWeekRangeLabel(weekOffset: number) {
  const dates = getWeekDates(weekOffset);
  const monday = dates[0];
  const friday = dates[4];
  return `${monday.toLocaleDateString("cs-CZ")} - ${friday.toLocaleDateString("cs-CZ")}`;
}

// Pomocná funkce: rozdíl v pracovních dnech mezi dvěma daty
function getWorkingDaysDiff(from: Date, to: Date): number {
  let count = 0;
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  const target = new Date(to);
  target.setHours(0, 0, 0, 0);

  while (d < target) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) { // vynechat víkendy
      count++;
    }
  }

  return count;
}

function LoginView({ onLogin, error, users }: { onLogin: (u: string, p: string) => void; error: string | null; users: User[] }) {
  const [username, setUsername] = useState(users[0]?.username || "");
  const [password, setPassword] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogin(username.trim(), password);
  };

  useEffect(() => {
    if (users.length && !users.find(u => u.username === username)) {
      setUsername(users[0].username);
    }
  }, [users]);

  return (
    <div className="container">
      <div className="card">
        <h2>Přihlášení</h2>
        <form onSubmit={handleSubmit}>
          <select value={username} onChange={(e) => setUsername(e.target.value)} className="input">
            {users.map((u) => (
              <option key={u.id} value={u.username}>
                {u.username} {u.name ? `(${u.name})` : ""}
              </option>
            ))}
          </select>
          <input
            placeholder="Heslo"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
          />
          <button type="submit" className="btn" style={{ width: "100%" }}>
            Přihlásit
          </button>
          {error && <div style={{ color: "#ef4444", marginTop: 10, textAlign: "center", fontWeight: 600 }}>{error}</div>}
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [view, setView] = useState<"login" | "reservations" | "userAdmin">("login");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);

  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset]);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.from("users").select("*").order("id");
      if (userData) setUsers(userData as User[]);
      const { data: resData } = await supabase.from("reservations").select("*").order("id");
      if (resData) setReservations(resData as Reservation[]);
    })();
  }, []);

  const handleLogin = (username: string, password: string) => {
    const found = users.find((u) => u.username === username && u.password === password);
    if (found) {
      setCurrentUser(found);
      setView("reservations");
      setLoginError(null);
    } else setLoginError("Neplatné jméno nebo heslo");
  };

  const handleReserve = async (place: number, date: Date, time_slot: string) => {
    if (!currentUser) return;

    // 🔸 Kontrola max. 2 pracovních dnů dopředu pro neprioritní uživatele
    const workingDiff = getWorkingDaysDiff(new Date(), date);
    if (!currentUser.priority && workingDiff > 2) {
      alert("Neprioritní uživatel může rezervovat maximálně 2 pracovní dny dopředu.");
      return;
    }

    const dateStr = date.toISOString().split("T")[0];
    const exists = reservations.find(
      (r) => r.place === place && r.date === dateStr && r.time_slot === time_slot
    );
    if (exists) return;

    const { data, error } = await supabase
      .from("reservations")
      .insert([{ place, userId: currentUser.id, date: dateStr, time_slot }])
      .select();

    if (error) {
      alert(error.message);
      return;
    }
    if (data) setReservations([...reservations, ...(data as Reservation[])]);
  };

  const handleCancel = async (id: number) => {
    if (!currentUser) return;
    const reservation = reservations.find((r) => r.id === id);
    if (!reservation) return;
    if (reservation.userId !== currentUser.id && currentUser.role !== "admin") return;
    const { error } = await supabase.from("reservations").delete().eq("id", id);
    if (error) {
      alert(error.message);
      return;
    }
    setReservations(reservations.filter((r) => r.id !== id));
  };

  if (view === "login") return <LoginView onLogin={handleLogin} error={loginError} users={users} />;

  return (
    <div>
      <div className="header">
        <h2>Vítej, {currentUser?.name}</h2>
        <div>
          {currentUser?.role === "admin" && (
            <button className="btn" style={{ marginRight: 8 }} onClick={() => setView("userAdmin")}>
              Správa uživatelů
            </button>
          )}
          <button className="btn" onClick={() => { setCurrentUser(null); setView("login"); }}>
            Odhlásit
          </button>
        </div>
      </div>

      <div className="main-content">
        <div className="weekbar">
          <button className="btn" onClick={() => setWeekOffset(weekOffset - 1)}>◀️ Předchozí týden</button>
          <strong>{getWeekRangeLabel(weekOffset)}</strong>
          <button className="btn" onClick={() => setWeekOffset(weekOffset + 1)}>Následující týden ▶️</button>
        </div>

        <div className="calendar-card">
          <div className="grid">
            {days.map((day, i) => (
              <div key={day} className="card">
                <h4>{day} {weekDates[i].toLocaleDateString("cs-CZ")}</h4>
                {times.map((time) => (
                  <div key={time} className="slot">
                    <strong>{time}</strong>
                    {places.map((place) => {
                      const dateStr = weekDates[i].toISOString().split("T")[0];
                      const reservation = reservations.find(
                        (r) => r.place === place && r.date === dateStr && r.time_slot === time
                      );
                      const owner = reservation ? users.find(u => u.id === reservation.userId) : null;
                      const isPriority = owner?.priority;

                      return (
                        <div
                          key={place}
                          className={
                            reservation
                              ? isPriority
                                ? "priority"
                                : "occupied"
                              : "free"
                          }
                        >
                          {reservation ? (
                            <>
                              <span>
                                {owner?.name} ({owner?.spz}) {isPriority && <span className="badge">prioritní</span>}
                              </span>
                              {(currentUser?.role === "admin" || reservation.userId === currentUser?.id) && (
                                <button className="btn btn-danger" onClick={() => handleCancel(reservation.id)}>
                                  Zrušit
                                </button>
                              )}
                            </>
                          ) : (
                            <button className="btn btn-success" onClick={() => handleReserve(place, weekDates[i], time)}>
                              Rezervovat
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
