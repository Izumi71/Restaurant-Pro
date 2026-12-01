import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { MessageSquare, Plus, Send, Users } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, LoadingPage, PageHeader } from '@/components/ui/Feedback';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtime } from '@/hooks/useRealtime';
import { supabase } from '@/lib/supabase';
import { cn, formatDateTime, formatTime, getErrorMessage, initials } from '@/lib/utils';
import { conversationSchema, messageSchema, type ConversationForm, type MessageForm } from '@/schemas';
import type { Conversation, Message, Profile } from '@/types/database';

interface ConversationMemberRow {
  conversation_id: string;
  user_id: string;
  last_read_at: string | null;
  profile: Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'role'> | null;
}

interface ConversationListItem extends Conversation {
  my_last_read_at: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
  members: Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'role'>[];
}

interface MessageRow extends Message {
  sender: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null;
}

function conversationTitle(conversation: ConversationListItem, currentUserId: string): string {
  if (conversation.name?.trim()) return conversation.name.trim();
  const others = conversation.members.filter((member) => member.id !== currentUserId);
  if (others.length === 0) return 'Conversación';
  return others.map((member) => member.full_name).join(', ');
}

function sortConversations(items: ConversationListItem[]): ConversationListItem[] {
  return [...items].sort((a, b) => {
    const aDate = a.last_message_at ?? a.created_at;
    const bDate = b.last_message_at ?? b.created_at;
    return new Date(bDate).getTime() - new Date(aDate).getTime();
  });
}

export default function MessagesPage() {
  const { user, profile } = useAuth();
  const { success, error: showError } = useToast();
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [creating, setCreating] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const conversationForm = useForm<ConversationForm>({
    resolver: zodResolver(conversationSchema),
    defaultValues: { name: '', member_ids: [] },
  });

  const messageForm = useForm<MessageForm>({
    resolver: zodResolver(messageSchema),
    defaultValues: { body: '' },
  });

  const selectedMemberIds = conversationForm.watch('member_ids');

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadProfiles = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('active', true)
      .order('full_name');
    if (error) throw error;
    setProfiles((data as Profile[]) ?? []);
  }, []);

  const loadConversations = useCallback(async (preferredId?: string | null) => {
    if (!user) {
      setConversations([]);
      setLoadingConversations(false);
      return;
    }

    const { data: memberRows, error: memberError } = await supabase
      .from('conversation_members')
      .select('conversation_id,last_read_at')
      .eq('user_id', user.id);
    if (memberError) throw memberError;

    const memberships = (memberRows ?? []) as { conversation_id: string; last_read_at: string | null }[];
    const ids = memberships.map((row) => row.conversation_id);
    if (ids.length === 0) {
      setConversations([]);
      setSelectedId(null);
      setLoadingConversations(false);
      return;
    }

    const [{ data: convData, error: convError }, { data: allMembers, error: membersError }, { data: recentMessages, error: messagesError }, { data: profileData, error: profileError }] =
      await Promise.all([
        supabase.from('conversations').select('*').in('id', ids),
        supabase
          .from('conversation_members')
          .select('conversation_id,user_id,last_read_at,profile:profiles(id,full_name,avatar_url,role)')
          .in('conversation_id', ids),
        supabase
          .from('messages')
          .select('conversation_id,body,created_at,sender_id')
          .in('conversation_id', ids)
          .order('created_at', { ascending: false }),
        supabase.from('profiles').select('id,full_name,avatar_url,role').eq('active', true),
      ]);

    if (convError) throw convError;
    if (membersError) throw membersError;
    if (messagesError) throw messagesError;
    if (profileError) throw profileError;

    const memberRowsTyped = (allMembers ?? []) as unknown as ConversationMemberRow[];
    const profileMap = new Map(
      ((profileData ?? []) as Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'role'>[]).map((p) => [p.id, p]),
    );
    const lastReadByConversation = new Map(memberships.map((row) => [row.conversation_id, row.last_read_at]));
    const membersByConversation = new Map<string, Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'role'>[]>();
    for (const row of memberRowsTyped) {
      const memberProfile = row.profile ?? profileMap.get(row.user_id) ?? null;
      if (!memberProfile) continue;
      const current = membersByConversation.get(row.conversation_id) ?? [];
      if (!current.some((member) => member.id === memberProfile.id)) {
        current.push(memberProfile);
      }
      membersByConversation.set(row.conversation_id, current);
    }

    // Fallback: si RLS solo devuelve el propio miembro, inferir participantes por remitentes de mensajes.
    for (const msg of (recentMessages ?? []) as { conversation_id: string; sender_id: string }[]) {
      const senderProfile = profileMap.get(msg.sender_id);
      if (!senderProfile) continue;
      const current = membersByConversation.get(msg.conversation_id) ?? [];
      if (!current.some((member) => member.id === senderProfile.id)) {
        current.push(senderProfile);
        membersByConversation.set(msg.conversation_id, current);
      }
    }
    const selfProfile = profileMap.get(user.id);
    if (selfProfile) {
      for (const id of ids) {
        const current = membersByConversation.get(id) ?? [];
        if (!current.some((member) => member.id === selfProfile.id)) {
          current.push(selfProfile);
          membersByConversation.set(id, current);
        }
      }
    }

    const lastMessageByConversation = new Map<string, { body: string; created_at: string }>();
    const unreadByConversation = new Map<string, number>();
    for (const msg of (recentMessages ?? []) as { conversation_id: string; body: string; created_at: string; sender_id: string }[]) {
      if (!lastMessageByConversation.has(msg.conversation_id)) {
        lastMessageByConversation.set(msg.conversation_id, { body: msg.body, created_at: msg.created_at });
      }
      const lastReadAt = lastReadByConversation.get(msg.conversation_id);
      const isUnread = msg.sender_id !== user.id && (!lastReadAt || new Date(msg.created_at).getTime() > new Date(lastReadAt).getTime());
      if (isUnread) {
        unreadByConversation.set(msg.conversation_id, (unreadByConversation.get(msg.conversation_id) ?? 0) + 1);
      }
    }

    const items: ConversationListItem[] = ((convData ?? []) as Conversation[]).map((conversation) => {
      const last = lastMessageByConversation.get(conversation.id);
      return {
        ...conversation,
        my_last_read_at: lastReadByConversation.get(conversation.id) ?? null,
        last_message: last?.body ?? null,
        last_message_at: last?.created_at ?? null,
        unread_count: unreadByConversation.get(conversation.id) ?? 0,
        members: membersByConversation.get(conversation.id) ?? [],
      };
    });

    const sorted = sortConversations(items);
    setConversations(sorted);
    const target = preferredId ?? selectedIdRef.current;
    if (target && sorted.some((conversation) => conversation.id === target)) {
      setSelectedId(target);
    } else {
      setSelectedId(sorted[0]?.id ?? null);
    }
    setLoadingConversations(false);
  }, [user]);

  const markRead = useCallback(async (conversationId: string) => {
    const { error } = await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId });
    if (error) throw error;
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, unread_count: 0, my_last_read_at: new Date().toISOString() }
          : conversation,
      ),
    );
  }, []);

  const loadMessages = useCallback(async (conversationId: string, silent = false) => {
    if (!silent) setLoadingMessages(true);
    const { data, error } = await supabase
      .from('messages')
      .select('*, sender:profiles(id,full_name,avatar_url)')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) {
      showError(getErrorMessage(error));
      if (!silent) setLoadingMessages(false);
      return;
    }
    setMessages((data ?? []) as unknown as MessageRow[]);
    if (!silent) setLoadingMessages(false);
    try {
      await markRead(conversationId);
    } catch (err) {
      showError(getErrorMessage(err));
    }
  }, [markRead, showError]);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      try {
        setLoadingConversations(true);
        await Promise.all([loadProfiles(), loadConversations()]);
      } catch (err) {
        showError(getErrorMessage(err));
        setLoadingConversations(false);
      }
    })();
  }, [loadConversations, loadProfiles, showError, user]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    void loadMessages(selectedId);
  }, [loadMessages, selectedId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, selectedId]);

  const refreshOnMessageChange = useCallback(() => {
    void loadConversations(selectedIdRef.current).catch((err) => showError(getErrorMessage(err)));
    if (selectedIdRef.current) {
      void loadMessages(selectedIdRef.current, true);
    }
  }, [loadConversations, loadMessages, showError]);

  useRealtime({
    table: 'messages',
    channelName: user ? `messages-page:${user.id}` : 'messages-page:anonymous',
    onChange: refreshOnMessageChange,
  });

  const toggleMember = (id: string) => {
    const current = conversationForm.getValues('member_ids');
    const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
    conversationForm.setValue('member_ids', next, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
  };

  const handleCreateConversation = conversationForm.handleSubmit(async (values) => {
    setCreating(true);
    try {
      const payload = {
        p_name: values.name?.trim() || null,
        p_member_ids: values.member_ids,
      };
      const { data, error } = await supabase.rpc('create_conversation', payload);
      if (error) throw error;
      const created = data as Conversation | null;
      success('Conversación creada correctamente.');
      setModalOpen(false);
      conversationForm.reset({ name: '', member_ids: [] });
      await loadConversations(created?.id ?? null);
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  });

  const handleSendMessage = messageForm.handleSubmit(async (values) => {
    if (!user || !selectedId) return;
    try {
      const { error } = await supabase.from('messages').insert({
        conversation_id: selectedId,
        sender_id: user.id,
        body: values.body.trim(),
      });
      if (error) throw error;
      messageForm.reset({ body: '' });
      await loadMessages(selectedId);
      await loadConversations(selectedId);
    } catch (err) {
      showError(getErrorMessage(err));
    }
  });

  if (!user) {
    return <EmptyState icon={<MessageSquare className="h-6 w-6" />} title="Inicia sesión" description="Debes iniciar sesión para ver tus mensajes." />;
  }

  if (loadingConversations) return <LoadingPage label="Cargando conversaciones…" />;

  const availableProfiles = profiles.filter((item) => item.id !== user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mensajes"
        description="Comunícate con el equipo en tiempo real."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
            Nueva conversación
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="grid min-h-[70vh] md:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="border-b border-ink-100 bg-ink-50/40 md:border-b-0 md:border-r">
            <div className="border-b border-ink-100 px-4 py-4">
              <h2 className="text-sm font-semibold text-ink-900">Conversaciones</h2>
              <p className="text-xs text-ink-500">{conversations.length} conversaciones</p>
            </div>
            <div className="max-h-[70vh] overflow-y-auto">
              {conversations.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<MessageSquare className="h-6 w-6" />}
                    title="Sin conversaciones"
                    description="Crea una nueva conversación para comenzar."
                    action={
                      <Button size="sm" onClick={() => setModalOpen(true)}>
                        Nueva conversación
                      </Button>
                    }
                  />
                </div>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {conversations.map((conversation) => {
                    const active = conversation.id === selectedId;
                    const title = conversationTitle(conversation, user.id);
                    return (
                      <li key={conversation.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(conversation.id)}
                          className={cn(
                            'w-full px-4 py-3 text-left transition-colors hover:bg-white',
                            active && 'bg-white',
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className={cn('truncate text-sm font-semibold', active ? 'text-brand-700' : 'text-ink-900')}>
                                {title}
                              </p>
                              <p className="mt-1 truncate text-xs text-ink-500">
                                {conversation.last_message ?? 'Sin mensajes todavía'}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <span className="text-[11px] text-ink-400">
                                {conversation.last_message_at ? formatDateTime(conversation.last_message_at) : formatDateTime(conversation.created_at)}
                              </span>
                              {conversation.unread_count > 0 && (
                                <Badge color="sky">{conversation.unread_count}</Badge>
                              )}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>

          <section className="flex min-h-[70vh] flex-col bg-white">
            {!selectedConversation ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  icon={<MessageSquare className="h-6 w-6" />}
                  title="Selecciona una conversación"
                  description="Elige una conversación de la lista o crea una nueva para empezar a chatear."
                />
              </div>
            ) : (
              <>
                <div className="border-b border-ink-100 px-5 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold text-ink-900">
                        {conversationTitle(selectedConversation, user.id)}
                      </h2>
                      <p className="truncate text-sm text-ink-500">
                        {selectedConversation.members.map((member) => member.full_name).join(', ')}
                      </p>
                    </div>
                    <Badge color={selectedConversation.is_group ? 'violet' : 'slate'}>
                      {selectedConversation.is_group ? 'Grupo' : 'Directa'}
                    </Badge>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-ink-50/30 px-4 py-4 sm:px-5">
                  {loadingMessages ? (
                    <LoadingPage label="Cargando mensajes…" />
                  ) : messages.length === 0 ? (
                    <div className="flex h-full items-center justify-center">
                      <EmptyState
                        icon={<MessageSquare className="h-6 w-6" />}
                        title="Aún no hay mensajes"
                        description="Envía el primer mensaje para iniciar la conversación."
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {messages.map((message) => {
                        const mine = message.sender_id === user.id;
                        const senderName = message.sender?.full_name ?? 'Usuario';
                        return (
                          <div key={message.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                            <div className={cn('max-w-[85%] sm:max-w-[70%]', mine ? 'items-end' : 'items-start')}>
                              {!mine && (
                                <p className="mb-1 px-1 text-xs font-medium text-ink-500">{senderName}</p>
                              )}
                              <div
                                className={cn(
                                  'rounded-2xl px-4 py-2.5 shadow-sm',
                                  mine
                                    ? 'rounded-br-md bg-brand-600 text-white'
                                    : 'rounded-bl-md border border-ink-100 bg-white text-ink-800',
                                )}
                              >
                                <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
                                <p className={cn('mt-1 text-[11px]', mine ? 'text-brand-100' : 'text-ink-400')}>
                                  {formatTime(message.created_at)}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="border-t border-ink-100 p-4">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Field
                        label="Mensaje"
                        className="mb-0"
                        error={messageForm.formState.errors.body?.message}
                      >
                        <Textarea
                          rows={2}
                          maxLength={2000}
                          placeholder="Escribe un mensaje..."
                          {...messageForm.register('body')}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey) {
                              event.preventDefault();
                              void handleSendMessage();
                            }
                          }}
                        />
                      </Field>
                    </div>
                    <Button
                      type="submit"
                      icon={<Send className="h-4 w-4" />}
                      loading={messageForm.formState.isSubmitting}
                      className="mb-0.5"
                    >
                      Enviar
                    </Button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!creating) {
            setModalOpen(false);
            conversationForm.reset({ name: '', member_ids: [] });
          }
        }}
        title="Nueva conversación"
        description="Selecciona participantes activos y, si quieres, un nombre para el grupo."
        size="lg"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setModalOpen(false);
                conversationForm.reset({ name: '', member_ids: [] });
              }}
              disabled={creating}
            >
              Cancelar
            </Button>
            <Button onClick={() => void handleCreateConversation()} loading={creating}>
              Crear conversación
            </Button>
          </>
        }
      >
        <form className="space-y-5" onSubmit={handleCreateConversation}>
          <Field label="Nombre del grupo" hint="Opcional. Útil para conversaciones de varias personas.">
            <Input
              placeholder="Ej. Equipo de sala"
              maxLength={80}
              {...conversationForm.register('name')}
            />
          </Field>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="label mb-0">Participantes</span>
              <span className="text-xs text-ink-500">{selectedMemberIds.length} seleccionados</span>
            </div>
            {availableProfiles.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No hay usuarios disponibles"
                description="No se encontraron otros perfiles activos para iniciar una conversación."
              />
            ) : (
              <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {availableProfiles.map((person) => {
                  const checked = selectedMemberIds.includes(person.id);
                  return (
                    <Checkbox
                      key={person.id}
                      checked={checked}
                      onChange={() => toggleMember(person.id)}
                      label={person.full_name}
                      description={person.role}
                    />
                  );
                })}
              </div>
            )}
            {conversationForm.formState.errors.member_ids?.message && (
              <p className="mt-2 text-xs font-medium text-rose-600">
                {conversationForm.formState.errors.member_ids.message}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-ink-100 bg-ink-50/60 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Tu usuario</p>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
                {initials(profile?.full_name ?? user.email ?? 'U')}
              </div>
              <div>
                <p className="text-sm font-medium text-ink-800">{profile?.full_name ?? user.email}</p>
                <p className="text-xs text-ink-500">Se añadirá automáticamente a la conversación.</p>
              </div>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
