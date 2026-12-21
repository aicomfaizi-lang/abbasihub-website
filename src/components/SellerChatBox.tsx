import React, { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { MessageSquare, Send, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { ChatMessage } from '../types/marketplace';

interface SellerChatBoxProps {
  chatId: string;
  currentUserId: string;
  currentUserName: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerOwnerId: string;
  sellerName: string;
  title?: string;
  onClose?: () => void;
}

export function buildWhatsAppDirectUrl(phone: string, text: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) {
    digits = `92${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export const SellerChatBox: React.FC<SellerChatBoxProps> = ({
  chatId,
  currentUserId,
  currentUserName,
  buyerId,
  buyerName,
  sellerId,
  sellerOwnerId,
  sellerName,
  title,
  onClose,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const [chatExists, setChatExists] = useState(false);

  useEffect(() => {
    if (!chatId) {
      setChatExists(false);
      return;
    }
    const unsubChat = onSnapshot(
      doc(db, 'chats', chatId),
      (snap) => {
        setChatExists(snap.exists());
      },
      () => {
        setChatExists(false);
      },
    );
    return () => unsubChat();
  }, [chatId]);

  useEffect(() => {
    if (!chatId || !chatExists) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'asc'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        setMessages(list);
      },
      () => {
        setMessages([]);
      },
    );
    return () => unsub();
  }, [chatId, chatExists]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || !currentUserId) return;
    setSending(true);
    setSendError('');
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'chats', chatId),
        {
          id: chatId,
          buyerId,
          buyerName: buyerName || 'Buyer',
          sellerId,
          sellerOwnerId,
          sellerName: sellerName || 'Store',
          lastMessage: cleaned,
          updatedAt: now,
        },
        { merge: true },
      );
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: currentUserId,
        senderName: currentUserName || 'User',
        text: cleaned,
        createdAt: now,
      });
      setText('');
    } catch (err) {
      console.error('Chat message send failed:', err);
      setSendError('Could not send message right now. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
      <div className="px-4 py-3 bg-[#0B5ED7] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <div className="font-display font-bold text-sm truncate">
              {title || `Chat with ${sellerName}`}
            </div>
            <div className="text-[11px] text-blue-100">Live in-app messaging</div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-2.5 h-72 overflow-y-auto bg-slate-50">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-400 text-center px-4">
            No messages yet. Say hello to start the conversation!
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderId === currentUserId;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    isMine
                      ? 'bg-[#0B5ED7] text-white rounded-br-sm'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                  }`}
                >
                  {!isMine && (
                    <div className="text-[10px] font-bold text-slate-500 mb-0.5">
                      {m.senderName}
                    </div>
                  )}
                  <div className="break-words">{m.text}</div>
                </div>
                <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                  {(() => {
                    const parsed = new Date(m.createdAt);
                    return Number.isNaN(parsed.getTime())
                      ? ''
                      : parsed.toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                  })()}
                </span>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {sendError && (
        <div className="px-3 py-1.5 bg-red-50 border-t border-red-100 text-[11px] font-medium text-red-600">
          {sendError}
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your message..."
          className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="h-10 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </div>
  );
};
