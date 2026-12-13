// Josh's late notice promises the plan or reply within 48 hours of the notice.
export const lateBy = (notice: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(new Date(notice).getTime() + 48 * 3600 * 1000));

// Formats an exact expected time sent by the server.
export const formatExpected = (at: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(at));
