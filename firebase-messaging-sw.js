// Activate updated FCM worker without waiting for every app window to close.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('notificationclick', event => {
  const match = /^now-match-([a-f0-9]{64})$/.exec(event.notification.tag);
  if (!match) return;
  event.stopImmediatePropagation();
  event.notification.close();
  const url = new URL('/#now-match=' + match[1], self.location.origin);
  event.waitUntil(self.clients.openWindow(url.href));
});

importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyD2evGU9oz4NvGIH4NllIfaVipFltt8f0Q',
  authDomain: 'hubbyhub-98c71.firebaseapp.com',
  projectId: 'hubbyhub-98c71',
  messagingSenderId: '97040838158',
  appId: '1:97040838158:web:47070af0ff42a9817fd65f'
});
firebase.messaging();
