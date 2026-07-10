import { format, isToday, parseISO } from "date-fns";
import { nl } from "date-fns/locale";

export function formatMatchDate(value: string): string {
  const date = parseISO(value);
  return isToday(date) ? "Vandaag" : format(date, "EEEE d MMMM", { locale: nl });
}

export function formatShortDate(value: string): string {
  return format(parseISO(value), "d MMM", { locale: nl });
}

export function formatTime(value: string | null): string {
  return value ? value.slice(0, 5) : "Tijd onbekend";
}

export function todayInAmsterdam(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
