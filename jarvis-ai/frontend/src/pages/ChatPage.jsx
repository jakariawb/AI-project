import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Send,
  Square,
  Plus,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  Pencil,
  Paperclip,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Brain,
  ExternalLink,
  Wrench,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { streamChatRequest, getErrorMessage } from '../services/api';
import {
  aiService,
  conversationService,
  fileService,
  memoryService,
} from '../services/jarvisApi';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import MarkdownRenderer from '../components/MarkdownRenderer';
import ConfirmModal from '../components/ConfirmModal';

export default function ChatPage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState([]);
  const [selectedFileId, setSelectedFileId] = useState('');

  const [loadingConv, setLoadingConv] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [speechLang, setSpeechLang] = useState('bn-BD');

  const abortRef = useRef(null);
  const bottomRef = useRef(null);
  const sendingRef = useRef(false);

  const voice = useVoiceAssistant({
    voiceName: user?.assistantSettings?.voiceName,
    voiceRate: user?.assistantSettings?.voiceRate || 1,
    voicePitch: user?.assistantSettings?.voicePitch || 1,
    voiceEnabled: user?.assistantSettings?.voiceEnabled !== false,
    recognitionLang: speechLang,
    onFinalTranscript: (spoken) => {
      setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
    },
  });

  const loadConversations = useCallback(async () => {
    try {
      const res = await conversationService.list();
      setConversations(res.conversations || []);
    } catch {
      // ignore initial list failure
    }
  }, []);

  const loadConversationMessages = useCallback(
    async (id) => {
      if (!id) {
        setActiveId(null);
        setMessages([]);
        return;
      }
      setLoadingConv(true);
      try {
        const res = await conversationService.getById(id);
        setActiveId(res.conversation._id);
        setMessages(res.conversation.messages || []);
      } catch (err) {
        showToast(getErrorMessage(err, 'Failed to load conversation.'), 'error');
      } finally {
        setLoadingConv(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadConversations();
    fileService
      .list()
      .then((res) => setFiles(res.files || []))
      .catch(() => {});
  }, [loadConversations]);

  useEffect(() => {
    const idParam = searchParams.get('id');
    const isNew = searchParams.get('new');
    if (isNew) {
      setActiveId(null);
      setMessages([]);
    } else if (idParam && idParam !== activeId) {
      loadConversationMessages(idParam);
    }
  }, [searchParams, activeId, loadConversationMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, generating]);

  const handleNewChat = () => {
    if (generating) return;
    setActiveId(null);
    setMessages([]);
    setSelectedFileId('');
    setSearchParams({});
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setGenerating(false);
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || generating || sendingRef.current) return;

    sendingRef.current = true;
    setInput('');
    setGenerating(true);

    const tempUserId = `temp-user-${Date.now()}`;
    const tempAiId = `temp-ai-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { _id: tempUserId, role: 'user', content: text, createdAt: new Date().toISOString() },
      { _id: tempAiId, role: 'assistant', content: '', createdAt: new Date().toISOString(), streaming: true },
    ]);

    const useStreaming = user?.assistantSettings?.streamingEnabled !== false;

    if (!useStreaming) {
      try {
        const res = await aiService.chat({
          conversationId: activeId,
          message: text,
          fileId: selectedFileId || undefined,
        });
        setActiveId(res.conversationId);
        setSearchParams({ id: res.conversationId });
        setMessages((prev) =>
          prev
            .filter((m) => m._id !== tempUserId && m._id !== tempAiId)
            .concat([res.userMessage, res.assistantMessage])
        );
        loadConversations();
        refreshUser();
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m._id !== tempAiId));
        showToast(getErrorMessage(err, 'AI response failed.'), 'error');
      } finally {
        sendingRef.current = false;
        setGenerating(false);
      }
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let resolvedConvId = activeId;

    try {
      await streamChatRequest({
        conversationId: activeId,
        message: text,
        fileId: selectedFileId || undefined,
        signal: controller.signal,
        onMeta: (meta) => {
          resolvedConvId = meta.conversationId;
          setActiveId(meta.conversationId);
          setSearchParams({ id: meta.conversationId });
          if (meta.userMessage) {
            setMessages((prev) =>
              prev.map((m) => (m._id === tempUserId ? meta.userMessage : m))
            );
          }
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) => (m._id === tempAiId ? { ...m, content: m.content + chunk } : m))
          );
        },
        onDone: (done) => {
          if (done.assistantMessage) {
            setMessages((prev) =>
              prev.map((m) => (m._id === tempAiId ? done.assistantMessage : m))
            );
          }
          loadConversations();
          refreshUser();
        },
        onError: (err) => {
          showToast(err.message, 'error');
        },
      });
    } catch (err) {
      if (err.name === 'AbortError') {
        showToast('Generation stopped.', 'info');
        if (resolvedConvId) loadConversationMessages(resolvedConvId);
      } else {
        setMessages((prev) => prev.filter((m) => m._id !== tempAiId));
        showToast(getErrorMessage(err, 'Streaming failed.'), 'error');
      }
    } finally {
      sendingRef.current = false;
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleRegenerate = async (assistantMessageId) => {
    if (!activeId || generating) return;
    setGenerating(true);
    try {
      const res = await aiService.regenerate({ conversationId: activeId, assistantMessageId });
      setMessages(res.messages || []);
      refreshUser();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not regenerate response.'), 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdit = async (messageId) => {
    if (!activeId || !editingText.trim() || generating) return;
    setGenerating(true);
    try {
      const res = await conversationService.editMessage(activeId, messageId, editingText.trim(), true);
      setMessages(res.conversation.messages || []);
      setEditingMsgId(null);
      setEditingText('');

      // Automatically regenerate assistant reply after edited prompt
      const regen = await aiService.regenerate({ conversationId: activeId });
      setMessages(regen.messages || []);
      loadConversations();
      refreshUser();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to edit message.'), 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!activeId || generating) return;
    try {
      const res = await conversationService.deleteMessage(activeId, messageId);
      setMessages(res.conversation.messages || []);
      showToast('Message removed.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not delete message.'), 'error');
    }
  };

  const handleDeleteConversation = async () => {
    if (!deleteTarget) return;
    try {
      await conversationService.remove(deleteTarget._id);
      if (activeId === deleteTarget._id) handleNewChat();
      await loadConversations();
      showToast('Conversation deleted.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Delete failed.'), 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleCopy = async (id, text) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSaveToMemory = async (content) => {
    try {
      await memoryService.create({
        memoryType: 'general',
        content: content.slice(0, 950),
        tags: ['from-chat'],
      });
      showToast('Saved to Personal AI Memory.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not save memory.'), 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-7.5rem)] lg:h-[calc(100vh-4rem)]">
      {/* Conversation History Sidebar */}
      <aside className="lg:col-span-3 jarvis-glass rounded-2xl p-3 flex flex-col max-h-56 lg:max-h-full overflow-hidden">
        <button type="button" onClick={handleNewChat} className="jarvis-btn-primary w-full mb-3">
          <Plus className="w-4 h-4" />
          New Conversation
        </button>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {conversations.length === 0 ? (
            <p className="text-xs text-[#94A3B8] text-center py-4">No chat history yet.</p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv._id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs transition cursor-pointer ${
                  activeId === conv._id
                    ? 'bg-[#00D9FF]/15 border border-[#00D9FF]/45 text-white'
                    : 'hover:bg-[#0D1424]/80 text-[#94A3B8] border border-transparent'
                }`}
                onClick={() => setSearchParams({ id: conv._id })}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-3.5 h-3.5 text-[#00D9FF] shrink-0" />
                  <span className="truncate">{conv.title}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(conv);
                  }}
                  aria-label="Delete conversation"
                  className="opacity-60 hover:opacity-100 hover:text-red-400 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Panel */}
      <section className="lg:col-span-9 jarvis-glass rounded-2xl flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="px-4 py-3 border-b border-[#00D9FF]/15 flex flex-wrap items-center justify-between gap-3 bg-[#0D1424]/60">
          <div>
            <h1 className="font-display font-semibold text-base text-white">
              JARVIS Neural Chat
            </h1>
            <p className="text-xs text-[#94A3B8]">
              Context-aware AI with personal memory & modular tools
            </p>
          </div>

          <div className="flex items-center gap-2">
            {voice.isSpeaking && (
              <button
                type="button"
                onClick={voice.stopSpeaking}
                className="jarvis-btn-secondary py-1.5 px-3 text-xs text-amber-300 border-amber-400/40"
              >
                <VolumeX className="w-3.5 h-3.5" />
                Stop Voice
              </button>
            )}
            <div className="flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5 text-[#94A3B8]" />
              <select
                aria-label="Attach uploaded document context"
                value={selectedFileId}
                onChange={(e) => setSelectedFileId(e.target.value)}
                className="rounded-lg bg-[#070B14] border border-[#00D9FF]/25 px-2.5 py-1.5 text-xs text-[#F8FAFC] outline-none max-w-[180px]"
              >
                <option value="">No document attached</option>
                {files.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.originalName}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {loadingConv ? (
            <div className="text-center text-sm text-[#94A3B8] py-12">Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-8">
              <div className="w-12 h-12 rounded-2xl bg-[#00D9FF]/15 border border-[#00D9FF]/40 flex items-center justify-center mb-4">
                <MessageSquare className="w-6 h-6 text-[#00D9FF]" />
              </div>
              <h2 className="font-display text-lg font-semibold text-white">
                Ready for your command, {user?.name}
              </h2>
              <p className="mt-1.5 text-sm text-[#94A3B8]">
                Ask a coding question, attach a document, request calculations, or manage tasks.
              </p>
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full text-left">
                {[
                  'Explain JavaScript async/await with examples',
                  'Create a high-priority task to review system logs',
                  'What is (42 * 18) + sqrt(625)?',
                  'Help me design a REST API architecture',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="rounded-xl border border-[#00D9FF]/20 bg-[#0D1424]/70 hover:border-[#00D9FF]/50 px-3 py-2.5 text-xs text-[#F8FAFC] transition"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg._id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-gradient-to-br from-[#00D9FF]/20 to-[#7C3AED]/20 border border-[#00D9FF]/40 text-white'
                        : 'bg-[#0D1424]/90 border border-[#00D9FF]/15 text-[#F8FAFC]'
                    }`}
                  >
                    {editingMsgId === msg._id ? (
                      <div className="space-y-2 min-w-[240px]">
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={3}
                          className="jarvis-input text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="jarvis-btn-secondary py-1 px-3 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(msg._id)}
                            className="jarvis-btn-primary py-1 px-3 text-xs"
                          >
                            Save & Regenerate
                          </button>
                        </div>
                      </div>
                    ) : isUser ? (
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    ) : msg.streaming && !msg.content ? (
                      <div className="flex items-center gap-2 text-xs font-mono text-[#00D9FF]">
                        <span className="w-2 h-2 rounded-full bg-[#00D9FF] animate-ping" />
                        JARVIS IS THINKING...
                      </div>
                    ) : (
                      <MarkdownRenderer content={msg.content} />
                    )}

                    {/* Tool & Source Metadata */}
                    {!isUser && msg.metadata?.toolsUsed?.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-[#00D9FF]/10 flex flex-wrap gap-1.5">
                        {msg.metadata.toolsUsed.map((tool) => (
                          <span
                            key={tool}
                            className="inline-flex items-center gap-1 rounded-md bg-[#7C3AED]/20 border border-[#7C3AED]/30 px-2 py-0.5 text-[11px] font-mono text-purple-200"
                          >
                            <Wrench className="w-3 h-3" />
                            {tool}
                          </span>
                        ))}
                      </div>
                    )}

                    {!isUser && msg.metadata?.sources?.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-[#00D9FF]/10 space-y-1">
                        <p className="text-[11px] font-mono text-[#94A3B8]">SOURCES</p>
                        <div className="flex flex-wrap gap-2">
                          {msg.metadata.sources.map((src, i) => (
                            <a
                              key={i}
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#00D9FF] hover:underline"
                            >
                              {src.title}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Message Action Controls */}
                  {!msg.streaming && (
                    <div className="mt-1.5 flex items-center gap-2 px-1 text-[#94A3B8]">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg._id, msg.content)}
                        title="Copy message"
                        className="hover:text-white p-1 transition"
                      >
                        {copiedId === msg._id ? (
                          <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {!isUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRegenerate(msg._id)}
                            disabled={generating}
                            title="Regenerate response"
                            className="hover:text-[#00D9FF] p-1 transition disabled:opacity-40"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          {voice.synthesisSupported && (
                            <button
                              type="button"
                              onClick={() => voice.speak(msg.content)}
                              title="Read aloud"
                              className="hover:text-[#22C55E] p-1 transition"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}

                      {isUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg._id);
                              setEditingText(msg.content);
                            }}
                            title="Edit message"
                            className="hover:text-[#00D9FF] p-1 transition"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveToMemory(msg.content)}
                            title="Save to Personal AI Memory"
                            className="hover:text-purple-300 p-1 transition"
                          >
                            <Brain className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(msg._id)}
                        title="Delete message"
                        className="hover:text-red-400 p-1 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="p-3 sm:p-4 border-t border-[#00D9FF]/15 bg-[#0D1424]/70"
        >
          {voice.voiceError && (
            <p className="mb-2 text-xs text-amber-300">{voice.voiceError}</p>
          )}
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={voice.isListening ? voice.stopListening : voice.startListening}
              title={voice.isListening ? 'Stop listening' : 'Dictate message'}
              className={`p-3 rounded-xl border transition shrink-0 ${
                voice.isListening
                  ? 'bg-[#22C55E]/20 border-[#22C55E] text-[#22C55E]'
                  : 'bg-[#111C30] border-[#00D9FF]/25 text-[#94A3B8] hover:text-white'
              }`}
            >
              {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSpeechLang((l) => (l === 'bn-BD' ? 'en-US' : 'bn-BD'))}
              title="Switch voice input language (Bangla / English)"
              className="px-2.5 py-3 rounded-xl border border-[#00D9FF]/25 bg-[#111C30] text-[11px] font-mono text-[#00D9FF] hover:border-[#00D9FF]/60 shrink-0"
            >
              {speechLang === 'bn-BD' ? 'BN' : 'EN'}
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                voice.isListening
                  ? 'Listening... speak clearly'
                  : 'Ask JARVIS anything... (Enter to send, Shift+Enter for new line)'
              }
              className="jarvis-input resize-none max-h-36 py-3"
            />

            {generating ? (
              <button
                type="button"
                onClick={handleStop}
                className="jarvis-btn-danger py-3 px-4 shrink-0"
                title="Stop generating"
              >
                <Square className="w-4 h-4" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="jarvis-btn-primary py-3 px-4 shrink-0"
                title="Send message"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </form>
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Conversation"
        message={`Delete "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleDeleteConversation}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
