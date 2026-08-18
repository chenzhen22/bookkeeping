// utils/chat-store.js
const MAX_PER_CHAT = 200;

function appendMessage(list, msg) {
  const next = [...(list || []), msg];
  if (next.length > MAX_PER_CHAT) next.splice(0, next.length - MAX_PER_CHAT);
  return next;
}

function deleteMessage(list, id) {
  return (list || []).filter(m => m.id !== id);
}

function clearConversation() {
  return [];
}

function lastPreview(list) {
  const arr = list || [];
  if (!arr.length) return '';
  const last = arr[arr.length - 1];
  if (!last) return '';
  if (last.type === 'voice') return '[语音]';
  return (last.content || '').toString();
}

module.exports = { appendMessage, deleteMessage, clearConversation, lastPreview, MAX_PER_CHAT };
