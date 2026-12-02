import { describe, expect, it } from "vitest";
import { addDays, dateInZone, daysBetween, reminderFields, reminderFor, validTimeZone } from "./reminder";

// 2026-12-03 17:00 UTC = İstanbul saatiyle 20:00
const NOW = Date.UTC(2026, 11, 3, 17, 0);
const row = (o) => ({ tz: "Europe/Istanbul", streak: 0, done_day: null, seen_day: "2026-12-03", last_sent: null, ...o });

describe("günlük hatırlatma", () => {
  it("tarih hesapları", () => {
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-11-30", "2026-12-03")).toBe(3);
    expect(dateInZone(NOW, "Europe/Istanbul")).toBe("2026-12-03");
    expect(dateInZone(Date.UTC(2026, 11, 3, 22, 30), "Europe/Istanbul")).toBe("2026-12-04");
    expect(dateInZone(NOW, "Uydurma/Bolge")).toBe("2026-12-03"); // geçersizse İstanbul
    expect(validTimeZone("America/New_York")).toBe(true);
    expect(validTimeZone("x".repeat(80))).toBe(false);
  });

  it("dün çalışıp bugün çalışmayana seri uyarısı gider", () => {
    const r = reminderFor(row({ streak: 5, done_day: "2026-12-02" }), NOW);
    expect(r.title).toContain("Serin bozulmak üzere");
    expect(r.body).toContain("5 günlük");
    expect(r.today).toBe("2026-12-03");
  });

  it("serisi olmayana genel hatırlatma gider", () => {
    expect(reminderFor(row({ done_day: "2026-11-20" }), NOW).title).toContain("kartları seni bekliyor");
    expect(reminderFor(row({}), NOW).title).toContain("kartları seni bekliyor");
  });

  it("bugün hedefini bitirene, bugün zaten bildirim alana ve uzun süredir gelmeyene gitmez", () => {
    expect(reminderFor(row({ streak: 3, done_day: "2026-12-03" }), NOW)).toBeNull();
    expect(reminderFor(row({ streak: 3, done_day: "2026-12-02", last_sent: "2026-12-03" }), NOW)).toBeNull();
    expect(reminderFor(row({ seen_day: "2026-11-01" }), NOW)).toBeNull();
  });

  it("uygulama durumundan bitirilen günün tarihi çıkar", () => {
    const now = new Date(2026, 11, 3, 12).getTime();
    expect(reminderFields({ day: 10, lastCompletedDay: 9, streak: 4 }, now)).toEqual({ streak: 4, done_day: "2026-12-02", seen_day: "2026-12-03" });
    expect(reminderFields({ day: 10, lastCompletedDay: 10, streak: 5 }, now).done_day).toBe("2026-12-03");
    expect(reminderFields({ day: 1, lastCompletedDay: 0, streak: 0 }, now).done_day).toBeNull();
  });
});
