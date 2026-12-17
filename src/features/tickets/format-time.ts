// Fixed to UTC and labelled so: the server does not know the reader's time zone.
export const formatTime = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
