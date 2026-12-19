import LiveOrders from "@/features/dashboard/live-orders";
import LiveReservations from "@/features/dashboard/live-reservations";
import NotificationLogPanel from "@/features/dashboard/notification-log";
/** Parallel slot: live orders + next reservations/waitlist + notification log. */
export default function NotificationsSlot() {
  return (
    <>
      <section aria-label="Live orders"><LiveOrders /></section>
      <section aria-label="Next reservations and waitlist"><LiveReservations /></section>
      <section aria-label="Notification log"><NotificationLogPanel /></section>
    </>
  );
}
