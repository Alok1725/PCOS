import { useEffect, useState, useRef } from 'react';
import { Bell, X, Info, Clock, AlertTriangle, Lightbulb } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { requestNotificationPermission, sendPushNotification } from '../utils/pushNotifications';
import { api } from '../lib/api';
import { todayStr } from '../utils/date';

export default function NotificationBell() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // "Now" for the relative timestamps; refreshed with each fetch instead of
  // calling Date.now() during render.
  const [now, setNow] = useState(() => Date.now());

  const unreadCount = notifications.filter(n => !n.is_read).length;

  // Fetch server notifications + generate smart reminders
  useEffect(() => {
    if (!user) return;

    const fetchAll = async () => {
      try {
        // Fetch from server
        const serverNotifs = await api.get(`/api/notifications/${user.id}`).catch(() => []);

        // Fetch today's logs to build smart reminders
        const today = todayStr();
        const [symptomsRes, waterRes, moodRes, assessRes, settingsRes, suppsRes] = await Promise.all([
          api.get(`/api/symptoms/${user.id}`).catch(() => []),
          api.get(`/api/water/${user.id}`).catch(() => ({ glasses: 0 })),
          api.get(`/api/mood/${user.id}`).catch(() => []),
          api.get(`/api/assessments/${user.id}`).catch(() => []),
          api.get(`/api/settings/${user.id}`).catch(() => ({})),
          api.get(`/api/supplements/${user.id}`).catch(() => []),
        ]);

        const userSettings = settingsRes || {};
        const remindSymptoms = userSettings.remind_symptoms !== false;
        const remindWater = userSettings.remind_water !== false;
        const remindMood = userSettings.remind_mood !== false;

        const symptoms = Array.isArray(symptomsRes) ? symptomsRes : [];
        const moods = Array.isArray(moodRes) ? moodRes : [];
        const assessments = Array.isArray(assessRes) ? assessRes : [];
        const supplements = Array.isArray(suppsRes) ? suppsRes : [];

        const hasLoggedSymptoms = symptoms.some(s => s.log_date === today);
        const hasLoggedWater = (waterRes?.glasses || 0) > 0;
        const hasLoggedMood = moods.some(m => m.log_date === today);
        const hasAssessments = assessments.length > 0;

        // Build smart reminder notifications (local, client-side)
        const smartReminders = [];
        const reminderReadKey = `cyclesync_reminders_read_${user.id}_${today}`;
        const readReminders = JSON.parse(localStorage.getItem(reminderReadKey) || '[]');
        
        // Daily reminders switch on at the user's saved reminder time
        // (Settings > Reminder time, "HH:MM" or "HH:MM:SS"), not fixed hours.
        const nowDate = new Date();
        const currentHour = nowDate.getHours();
        const nowMinutes = currentHour * 60 + nowDate.getMinutes();
        const [rh, rm] = String(userSettings.reminder_time || '09:00').split(':').map(Number);
        const reminderMinutes = (Number.isInteger(rh) && rh >= 0 && rh < 24 ? rh : 9) * 60 + (Number.isInteger(rm) && rm >= 0 && rm < 60 ? rm : 0);
        const remindersActive = nowMinutes >= reminderMinutes;
        const shouldPushWater = remindersActive && remindWater && !hasLoggedWater;
        const shouldPushStats = remindersActive && ((remindSymptoms && !hasLoggedSymptoms) || (remindMood && !hasLoggedMood));

        if (remindersActive && !hasLoggedSymptoms && remindSymptoms) {
          const id = `reminder_symptoms_${today}`;
          smartReminders.push({
            id, type: 'reminder', title: 'Log your symptoms', 
            message: "You haven't logged any symptoms today. Tracking daily helps the AI give better insights!",
            created_at: new Date().toISOString(), is_read: readReminders.includes(id), is_local: true,
          });
        }
        if (remindersActive && !hasLoggedMood && remindMood) {
          const id = `reminder_mood_${today}`;
          smartReminders.push({
            id, type: 'reminder', title: 'How are you feeling?',
            message: "Take a moment to log your mood. It helps track emotional patterns alongside physical symptoms.",
            created_at: new Date().toISOString(), is_read: readReminders.includes(id), is_local: true,
          });
        }
        
        if (shouldPushStats) {
           sendPushNotification('Time for your daily log', { 
             body: "You haven't logged your health stats today. Take a quick moment for yourself!",
             id: `push_stats_${today}`
           });
        }

        if (remindersActive && !hasLoggedWater && remindWater) {
          const id = `reminder_water_${today}`;
          smartReminders.push({
            id, type: 'reminder', title: 'Track water intake',
            message: "Staying hydrated is crucial for hormonal balance. Log your water intake today!",
            created_at: new Date().toISOString(), is_read: readReminders.includes(id), is_local: true,
          });
          
          if (shouldPushWater) {
             sendPushNotification('Hydration reminder', {
               body: "Don't forget to drink water today! Your body will thank you.",
               id: `push_water_${today}`
             });
          }
        }
        if (!hasAssessments) {
          const id = `reminder_upload_${today}`;
          smartReminders.push({
            id, type: 'reminder', title: 'Upload your first report',
            message: "Get started by uploading an ultrasound or blood test report for your personalized PCOS screening.",
            created_at: new Date().toISOString(), is_read: readReminders.includes(id), is_local: true,
          });
        }
        
        // Supplements Reminders
        supplements.forEach(supp => {
          if (!supp.takenToday) {
             // Check if it's the right time of day based on timing. These are
             // the values the dashboard saves (morning | with_meal | evening |
             // bedtime); the old 'afternoon'/'night' keys never matched.
             const timing = supp.timing || 'morning';
             const DUE_HOURS = {
               morning: [6, 12],
               with_meal: [12, 22],
               evening: [17, 22],
               bedtime: [20, 24],
               afternoon: [12, 18], // older rows
               night: [18, 24],
             };
             const [from, to] = DUE_HOURS[timing] || DUE_HOURS.morning;
             const isDue = currentHour >= from && currentHour < to;
             
             if (isDue) {
                const id = `reminder_supp_${supp.id}_${today}`;
                smartReminders.push({
                  id, type: 'reminder', title: `Supplement: ${supp.name}`,
                  message: `It's time to take your ${supp.name}. ${supp.hint?.hint || ''}`,
                  created_at: new Date().toISOString(), is_read: readReminders.includes(id), is_local: true,
                });
                
                sendPushNotification(`Time for: ${supp.name}`, {
                   body: `Reminder: It's time to take ${supp.name}.`,
                   id: `push_supp_${supp.id}_${today}`
                });
             }
          }
        });

        // Merge: smart reminders on top, then server notifications
        const allNotifs = [...smartReminders, ...(Array.isArray(serverNotifs) ? serverNotifs : [])];
        setNotifications(allNotifs);
      } catch {
        setNotifications([]);
      }
      setNow(Date.now());
    };

    fetchAll();
    // Refresh every 5 minutes, and right after reminder settings are saved
    const interval = setInterval(fetchAll, 5 * 60 * 1000);
    window.addEventListener('cyclesync:settings-updated', fetchAll);
    return () => {
      clearInterval(interval);
      window.removeEventListener('cyclesync:settings-updated', fetchAll);
    };
  }, [user]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Mark all as read when opening the dropdown
  const handleOpen = () => {
    const wasOpen = open;
    setOpen(!open);

    if (!wasOpen) {
      setNow(Date.now());
      // Browsers only allow the permission prompt from a user gesture, so ask
      // here (first time the bell is opened) rather than on page load.
      requestNotificationPermission().catch(() => {});

      // Mark all unread as read
      const today = todayStr();
      const reminderReadKey = `cyclesync_reminders_read_${user?.id}_${today}`;

      // Mark local reminders as read in localStorage
      const localIds = notifications.filter(n => n.is_local && !n.is_read).map(n => n.id);
      if (localIds.length > 0) {
        const existing = JSON.parse(localStorage.getItem(reminderReadKey) || '[]');
        localStorage.setItem(reminderReadKey, JSON.stringify([...existing, ...localIds]));
      }

      // Mark server notifications as read
      const hasServerUnread = notifications.some(n => !n.is_local && !n.is_read);
      if (hasServerUnread && user) {
        api.patch(`/api/notifications/read-all/${user.id}`, {}).catch(() => {});
      }

      // Update local state
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    }
  };

  const markRead = (id) => {
    const notif = notifications.find(n => n.id === id);
    if (!notif || notif.is_read) return;

    if (notif.is_local) {
      const today = todayStr();
      const reminderReadKey = `cyclesync_reminders_read_${user?.id}_${today}`;
      const existing = JSON.parse(localStorage.getItem(reminderReadKey) || '[]');
      localStorage.setItem(reminderReadKey, JSON.stringify([...existing, id]));
    } else {
      api.patch(`/api/notifications/${id}/read`, {}).catch(() => {});
    }
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
  };

  const typeIcon = { info: Info, reminder: Clock, alert: AlertTriangle, tip: Lightbulb };

  const getTimeAgo = (dateStr) => {
    const mins = Math.floor((now - new Date(dateStr).getTime()) / 60000);
    if (!Number.isFinite(mins) || mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={handleOpen}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative h-10 w-10 flex items-center justify-center rounded-md hover:bg-muted transition-colors"
      >
        <Bell className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 ring-2 ring-background bg-primary text-primary-foreground text-[10px] font-semibold tabular rounded-full flex items-center justify-center"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="surface-raised absolute right-0 top-12 w-[min(20rem,calc(100vw-2rem))] rounded-xl z-50 overflow-hidden">
          <div className="px-3 py-2.5 border-b flex items-center justify-between">
            <h3 className="font-semibold text-sm">Notifications</h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notifications"
              className="h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="text-center py-8">
                <Bell className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">You're all caught up.</p>
              </div>
            ) : notifications.map(n => {
              const TypeIcon = typeIcon[n.type] || Info;
              return (
                <button
                  type="button"
                  key={n.id}
                  className={`w-full text-left p-3 border-b last:border-0 hover:bg-muted/60 transition-colors ${!n.is_read ? 'bg-secondary/50' : ''}`}
                  onClick={() => markRead(n.id)}
                >
                  <div className="flex items-start gap-2.5">
                    <TypeIcon
                      className={`h-4 w-4 flex-shrink-0 mt-0.5 ${n.type === 'alert' ? 'text-warning' : 'text-primary'}`}
                      aria-hidden="true"
                    />
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm ${!n.is_read ? 'font-semibold' : 'font-medium'}`}>
                        {!n.is_read && <span className="sr-only">Unread: </span>}
                        {n.title}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">{getTimeAgo(n.created_at)}</p>
                    </div>
                    {!n.is_read && <div className="w-2 h-2 bg-primary rounded-full flex-shrink-0 mt-1.5" aria-hidden="true" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
