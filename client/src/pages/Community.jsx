import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';
import { Card, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { Heart, PenLine, MessageSquare, Trash2, Share2, Check } from 'lucide-react';

const TAGS = ['all', 'diet', 'exercise', 'mental_health', 'success_story', 'tips', 'question'];

import { api } from '../lib/api';

export default function Community() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTag, setActiveTag] = useState('all');
  const [newPost, setNewPost] = useState('');
  const [newTags, setNewTags] = useState([]);
  const [posting, setPosting] = useState(false);
  const [displayName, setDisplayName] = useState('Anonymous Warrior');
  const [showCompose, setShowCompose] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [postError, setPostError] = useState('');
  const [likingIds, setLikingIds] = useState(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const fetchIdRef = useRef(0);

  const copyToClipboard = async (postId) => {
    const url = `${window.location.origin}/community?post=${postId}`;
    try {
      // Try modern clipboard API first
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        // Fallback for HTTP (non-secure context)
        const textArea = document.createElement('textarea');
        textArea.value = url;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        textArea.style.top = '-9999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopiedId(postId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
      setActionError("Couldn't copy the link. You can copy it from the address bar instead.");
    }
  };

  // Loads one page of posts. Page 1 replaces the list; later pages append.
  // A request id drops responses for a tag the user has already moved away from.
  const fetchPosts = (tag, pageNum = 1) => {
    const reqId = ++fetchIdRef.current;
    if (pageNum === 1) setLoading(true); else setLoadingMore(true);
    setLoadError('');
    const params = new URLSearchParams({ page: String(pageNum) });
    if (tag && tag !== 'all') params.set('tag', tag);
    api.get(`/api/community?${params}`)
      .then(d => {
        if (reqId !== fetchIdRef.current) return;
        const list = Array.isArray(d?.posts) ? d.posts : [];
        setPosts(prev => {
          if (pageNum === 1) return list;
          const seen = new Set(prev.map(p => p.id));
          return [...prev, ...list.filter(p => !seen.has(p.id))];
        });
        setTotal(typeof d?.total === 'number' ? d.total : null);
        setPage(pageNum);
      })
      .catch(err => {
        if (reqId !== fetchIdRef.current) return;
        setLoadError(err.message || "Couldn't load posts. Please try again.");
      })
      .finally(() => {
        if (reqId !== fetchIdRef.current) return;
        setLoading(false);
        setLoadingMore(false);
      });
  };

  useEffect(() => {
    fetchPosts(activeTag, 1);
  }, [activeTag]);

  // A shared link (/community?post=<id>) scrolls to that post once it's loaded
  const sharedPostId = new URLSearchParams(window.location.search).get('post');
  useEffect(() => {
    if (!sharedPostId || loading) return;
    document.getElementById(`post-${sharedPostId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [sharedPostId, loading]);

  useEffect(() => {
    if (!user) return;
    api.get(`/api/profile/${user.id}`)
      .then(d => { if (d?.full_name) setDisplayName(d.full_name.split(' ')[0]); })
      .catch(() => {});
  }, [user]);

  const handlePost = async () => {
    if (!newPost.trim() || posting) return;
    setPosting(true);
    setPostError('');
    try {
      const data = await api.post('/api/community', { displayName, content: newPost.trim(), tags: newTags });
      // Only show it in the current list if it matches the active tag filter
      if (activeTag === 'all' || (data?.tags || []).includes(activeTag)) {
        setPosts(prev => [data, ...prev]);
      }
      setTotal(t => (typeof t === 'number' ? t + 1 : t));
      setNewPost('');
      setNewTags([]);
      setShowCompose(false);
    } catch (e) {
      console.error(e);
      setPostError(e.message || "Couldn't publish your post. Please try again.");
    }
    finally { setPosting(false); }
  };

  const handleLike = async (postId) => {
    if (likingIds.has(postId)) return; // ignore double-clicks while a like is in flight
    setActionError('');
    setLikingIds(prev => new Set(prev).add(postId));
    try {
      const updated = await api.patch(`/api/community/${postId}/like`, {});
      setPosts(prev => prev.map(p => p.id === postId ? { ...p, likes: updated.likes, liked_by: updated.liked_by } : p));
    } catch (err) {
      setActionError(err.status === 404
        ? 'That post no longer exists.'
        : err.message || "Couldn't update your like. Please try again.");
      if (err.status === 404) setPosts(prev => prev.filter(p => p.id !== postId));
    } finally {
      setLikingIds(prev => { const next = new Set(prev); next.delete(postId); return next; });
    }
  };

  const handleDelete = async (postId) => {
    setActionError('');
    setDeletingId(postId);
    try {
      await api.delete(`/api/community/${postId}`);
      setPosts(prev => prev.filter(p => p.id !== postId));
      setTotal(t => (typeof t === 'number' ? Math.max(0, t - 1) : t));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err.message || "Couldn't delete your post. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const hasMore = typeof total === 'number' ? posts.length < total : false;

  const timeAgo = (date) => {
    const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto w-full pb-24 md:pb-0">
        <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">Community</h1>
              <p className="text-sm text-muted-foreground mt-1">Connect with other warriors. Share, support, inspire.</p>
            </div>
            <Button
              onClick={() => setShowCompose(!showCompose)}
              aria-expanded={showCompose}
              size="sm"
            >
              <PenLine className="h-4 w-4 mr-1.5" aria-hidden="true" /> New post
            </Button>
          </div>

          {/* Compose */}
          {showCompose && (
            <Card>
              <CardContent className="pt-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-secondary text-secondary-foreground flex items-center justify-center text-xs font-semibold" aria-hidden="true">
                    {displayName[0]?.toUpperCase() || '?'}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Posting as</p>
                    <p className="text-sm font-semibold">{displayName}</p>
                  </div>
                </div>
                <Textarea
                  value={newPost}
                  onChange={e => setNewPost(e.target.value)}
                  placeholder="Share your experience, tip, or question..."
                  aria-label="Post text"
                  maxLength={5000}
                  className="resize-none"
                  rows={3}
                />
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags">
                  {TAGS.filter(t => t !== 'all').map(tag => {
                    const selected = newTags.includes(tag);
                    return (
                      <button
                        type="button"
                        key={tag}
                        aria-pressed={selected}
                        onClick={() => setNewTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])}
                        className={`text-sm min-h-[36px] px-3 rounded-full border transition-colors
                          ${selected ? 'bg-secondary text-secondary-foreground border-primary/30 font-semibold' : 'border-border text-muted-foreground hover:bg-muted'}
                        `}
                      >
                        #{tag.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
                {postError && <p role="alert" className="text-sm text-destructive">{postError}</p>}
                <div className="flex justify-end">
                  <Button size="sm" onClick={handlePost} disabled={posting || !newPost.trim()}>
                    {posting ? 'Posting...' : 'Post'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Tag filters */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none" role="group" aria-label="Filter by tag">
            {TAGS.map(tag => (
              <button
                type="button"
                key={tag}
                aria-pressed={activeTag === tag}
                onClick={() => setActiveTag(tag)}
                className={`text-sm min-h-[40px] px-3.5 rounded-full whitespace-nowrap transition-colors
                  ${activeTag === tag
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                  }
                `}
              >
                {tag === 'all' ? 'All' : `#${tag.replace('_', ' ')}`}
              </button>
            ))}
          </div>

          {actionError && (
            <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <span>{actionError}</span>
              <button type="button" onClick={() => setActionError('')} className="shrink-0 text-xs underline">Dismiss</button>
            </div>
          )}

          {/* Posts */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-28 skeleton-shimmer rounded-xl" />
              ))}
            </div>
          ) : loadError && posts.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <p role="alert" className="text-sm text-destructive">{loadError}</p>
                <Button size="sm" variant="outline" onClick={() => fetchPosts(activeTag, 1)}>Try again</Button>
              </CardContent>
            </Card>
          ) : posts.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <MessageSquare className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">
                  {activeTag === 'all'
                    ? 'No posts yet. Be the first to share.'
                    : `No posts tagged #${activeTag.replace('_', ' ')} yet.`}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {posts.map(post => {
                const liked = (post.liked_by || []).includes(user?.id);
                return (
                  <Card key={post.id} id={`post-${post.id}`} className={sharedPostId === post.id ? 'ring-2 ring-primary/40' : undefined}>
                    <CardContent className="pt-4 pb-3">
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-full bg-secondary text-secondary-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0" aria-hidden="true">
                          {(post.display_name || 'A')[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-semibold">{post.display_name || 'Anonymous'}</span>
                            <span className="text-xs text-muted-foreground">{timeAgo(post.created_at)}</span>
                          </div>
                          <p className="text-sm leading-relaxed mb-2">{post.content}</p>
                          {post.tags?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mb-2">
                              {post.tags.map(tag => (
                                <span key={tag} className="text-xs px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                                  #{tag.replace('_', ' ')}
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleLike(post.id)}
                              disabled={likingIds.has(post.id)}
                              aria-pressed={liked}
                              aria-label={`${liked ? 'Unlike' : 'Like'} post, ${post.likes || 0} likes`}
                              className={`flex items-center gap-1.5 min-h-[40px] -my-2 px-1 text-sm transition-colors ${liked ? 'text-primary font-semibold' : 'text-muted-foreground hover:text-primary'}`}
                            >
                              <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-primary text-primary' : ''}`} aria-hidden="true" />
                              <span className="tabular">{post.likes || 0}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(post.id)}
                              className={`flex items-center gap-1.5 min-h-[40px] -my-2 px-1 text-sm transition-colors ${copiedId === post.id ? 'text-success' : 'text-muted-foreground hover:text-primary'}`}
                            >
                              {copiedId === post.id
                                ? <><Check className="h-3 w-3" aria-hidden="true" /> Link copied</>
                                : <><Share2 className="h-3 w-3" aria-hidden="true" /> Share</>}
                            </button>
                            {post.user_id === user?.id && (
                              confirmDeleteId === post.id ? (
                                // Two-step delete so a stray click can't remove a post
                                <span className="flex items-center gap-2 text-xs" role="group" aria-label="Confirm delete">
                                  <span className="text-muted-foreground">Delete this post?</span>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(post.id)}
                                    disabled={deletingId === post.id}
                                    className="font-semibold text-destructive hover:underline disabled:opacity-50"
                                  >
                                    {deletingId === post.id ? 'Deleting...' : 'Yes, delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    disabled={deletingId === post.id}
                                    className="text-muted-foreground hover:text-foreground"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(post.id)}
                                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" /> Delete
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
              {loadError && <p role="alert" className="text-sm text-destructive text-center">{loadError}</p>}
              {hasMore && (
                <div className="flex justify-center pt-1">
                  <Button variant="outline" size="sm" onClick={() => fetchPosts(activeTag, page + 1)} disabled={loadingMore}>
                    {loadingMore ? 'Loading...' : 'Load more posts'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
