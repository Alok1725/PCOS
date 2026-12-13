import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import Sidebar from '../components/layout/Sidebar';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import {
  MapPin, Star, ExternalLink, Loader2, Stethoscope, Heart, Activity, Navigation,
  Video, ChevronDown, ChevronUp, PenLine, HelpCircle
} from 'lucide-react';

// Google Maps Embed API key (restrict it by HTTP referrer in Google Cloud).
// Without one the embedded map is replaced by a link to Google Maps.
const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY || 'AIzaSyBFw0Qbyq9zTFTd-tUY6dZWTgaQzuU17R8';

const SPECIALIST_TYPES = [
  { id: 'gynecologist', title: 'Gynecologist', subtitle: 'PCOS diagnosis, menstrual issues', icon: Heart, searchQuery: 'gynecologist+doctor+near+me' },
  { id: 'endocrinologist', title: 'Endocrinologist', subtitle: 'Hormonal imbalances, insulin', icon: Activity, searchQuery: 'endocrinologist+doctor+near+me' },
  { id: 'dermatologist', title: 'Dermatologist', subtitle: 'Acne, hirsutism, hair loss', icon: Stethoscope, searchQuery: 'dermatologist+doctor+near+me' },
];

const TELEHEALTH_PLATFORMS = [
  { name: 'Practo', url: 'https://www.practo.com/consult/gynecologist', desc: 'Video consult with top gynecologists' },
  { name: 'Apollo 24|7', url: 'https://www.apollo247.com/specialties/gynaecology', desc: 'AI-powered doctor matching for PCOS' },
  { name: 'DocOn', url: 'https://www.docon.co.in/', desc: 'Instant video consultations 24/7' },
  { name: 'Tata 1mg', url: 'https://www.1mg.com/online-doctor-consultation', desc: 'Affordable specialist consultations' },
];

const FAQ_QUESTIONS = [
  'What is PCOS and what causes it?',
  'Can PCOS be cured permanently?',
  'What foods should I eat and avoid with PCOS?',
  'How does PCOS affect fertility?',
  'What are the best exercises for managing PCOS?',
  'How do I know if my PCOS is getting better?',
  'Should I take supplements for PCOS?',
  'Can stress make PCOS worse?',
];

export default function Consult() {
  const { user } = useAuth();
  const [location, setLocation] = useState(null);
  const [locationName, setLocationName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSpecialist, setActiveSpecialist] = useState(SPECIALIST_TYPES[0]);
  const [activeTab, setActiveTab] = useState('find');

  // Reviews state
  const [reviews, setReviews] = useState([]);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewForm, setReviewForm] = useState({ doctorName: '', specialty: '', location: '', rating: 5, reviewText: '' });
  const [postingReview, setPostingReview] = useState(false);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewPostError, setReviewPostError] = useState('');

  // FAQ state
  const [expandedFaq, setExpandedFaq] = useState(null);
  const [faqAnswers, setFaqAnswers] = useState({});
  const [faqLoading, setFaqLoading] = useState(null);
  const [faqErrors, setFaqErrors] = useState({});
  const [latestRisk, setLatestRisk] = useState('none');

  useEffect(() => { detectLocation(); }, []);

  useEffect(() => {
  api.get('/api/reviews')
    .then(d => setReviews(Array.isArray(d) ? d : []))
    .catch(() => setReviewsError("Couldn't load reviews right now. Please refresh to try again."))
    .finally(() => setReviewsLoading(false));
  }, []);

  useEffect(() => {
  if (!user) return;

  api.get(`/api/assessments/${user.id}`)
    .then(d => {
      if (Array.isArray(d) && d.length > 0) {
        setLatestRisk(d[0].risk_level || 'none');
      }
    })
    .catch(() => {});
  }, [user]);

  const detectLocation = () => {
    setLoading(true); setError('');
    if (!navigator.geolocation) { setError('Location is not supported in this browser.'); setLoading(false); return; }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        setLocation({ lat: latitude, lng: longitude });
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=12`);
          const data = await res.json();
          setLocationName(data.address?.city || data.address?.town || data.address?.state_district || 'your area');
        } catch { setLocationName('your area'); }
        setLoading(false);
      },
      () => { setError("We couldn't get your location. Allow location access and try again, or search Google Maps directly."); setLoading(false); },
      { timeout: 10000 }
    );
  };

  const getGoogleMapsSearchUrl = (query) => location ? `https://www.google.com/maps/search/${query}/@${location.lat},${location.lng},13z` : `https://www.google.com/maps/search/${query}`;
  const getGoogleMapsEmbedUrl = () => location && MAPS_KEY ? `https://www.google.com/maps/embed/v1/search?key=${encodeURIComponent(MAPS_KEY)}&q=${activeSpecialist.searchQuery}&center=${location.lat},${location.lng}&zoom=13` : null;

  const handlePostReview = async () => {
  if (!reviewForm.doctorName.trim() || postingReview) return;

  setPostingReview(true);
  setReviewPostError('');

  try {
    const data = await api.post('/api/reviews', {
      ...reviewForm,
      doctorName: reviewForm.doctorName.trim(),
    });

    setReviews(prev => [data, ...prev]);
    setReviewsError('');
    setReviewForm({
      doctorName: '',
      specialty: '',
      location: '',
      rating: 5,
      reviewText: ''
    });
    setShowReviewForm(false);
  } catch (e) {
    console.error(e);
    setReviewPostError(e.message || "Couldn't post your review. Please try again.");
  } finally {
    setPostingReview(false);
  }
};

  const handleFaqExpand = async (question) => {
  if (expandedFaq === question) {
    setExpandedFaq(null);
    return;
  }

  setExpandedFaq(question);

  if (faqAnswers[question]) return;
  loadFaqAnswer(question);
};

  const loadFaqAnswer = async (question) => {
  setFaqErrors(prev => ({ ...prev, [question]: false }));
  setFaqLoading(question);

  try {
    const data = await api.post('/api/ai/faq', {
      question,
      riskLevel: latestRisk,
    });

    setFaqAnswers(prev => ({
      ...prev,
      [question]: data?.answer || ''
    }));
  } catch {
    // Not cached, so collapsing and reopening the question retries it
    setFaqErrors(prev => ({ ...prev, [question]: true }));
  } finally {
    setFaqLoading(null);
  }
};

  const embedUrl = getGoogleMapsEmbedUrl();

  const TABS = [
    { id: 'find', label: 'Find doctors', icon: MapPin },
    { id: 'telehealth', label: 'Telehealth', icon: Video },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'faq', label: 'FAQ', icon: HelpCircle },
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-4 md:p-8 pb-24 md:pb-8">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h1 className="font-display text-3xl font-semibold tracking-tight">Consult and care</h1>
              <p className="text-muted-foreground mt-1">
                {locationName ? <>Showing results near <span className="font-medium text-foreground">{locationName}</span></> : 'Find specialists, book consultations, read reviews'}
              </p>
            </div>
            {location && (
              <div className="flex items-center gap-2 text-sm bg-success/10 text-success px-3 py-1.5 rounded-full border border-success/30">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Location detected
              </div>
            )}
          </div>

          {/* Tab switcher */}
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap" role="group" aria-label="Consult sections">
            {TABS.map(tab => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  type="button"
                  aria-pressed={isActive}
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center sm:justify-start gap-1.5 text-sm min-h-[40px] px-3.5 py-2 rounded-md whitespace-nowrap font-medium transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <TabIcon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Find doctors tab */}
          {activeTab === 'find' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {SPECIALIST_TYPES.map((type) => {
                  const isActive = activeSpecialist.id === type.id;
                  const IconComp = type.icon;
                  return (
                    <button
                      type="button"
                      key={type.id}
                      aria-pressed={isActive}
                      onClick={() => setActiveSpecialist(type)}
                      className={`text-left rounded-xl border p-4 flex items-center gap-3 transition-colors ${
                        isActive ? 'border-primary bg-secondary' : 'bg-card border-border hover:border-primary/40'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-md bg-secondary flex items-center justify-center flex-shrink-0">
                        <IconComp className="h-5 w-5 text-primary" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-sm">{type.title}</h3>
                        <p className="text-xs text-muted-foreground">{type.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {loading ? (
                <Card><CardContent className="flex flex-col items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary mb-4" aria-hidden="true" /><p className="text-muted-foreground">Detecting location...</p></CardContent></Card>
              ) : error ? (
                <Card><CardContent className="flex flex-col items-center justify-center py-16 text-center space-y-4"><MapPin className="h-12 w-12 text-muted-foreground/40" aria-hidden="true" /><p className="text-muted-foreground">{error}</p><div className="flex flex-wrap justify-center gap-2"><Button onClick={detectLocation} variant="outline"><Navigation className="mr-2 h-4 w-4" aria-hidden="true" /> Try again</Button><Button onClick={() => window.open(getGoogleMapsSearchUrl(activeSpecialist.searchQuery), '_blank', 'noopener,noreferrer')}><ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" /> Search on Google Maps</Button></div></CardContent></Card>
              ) : (
                <Card className="overflow-hidden">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <activeSpecialist.icon className="h-4 w-4 text-primary" aria-hidden="true" /> {activeSpecialist.title}s near you
                      </CardTitle>
                      <Button size="sm" variant="outline" onClick={() => window.open(getGoogleMapsSearchUrl(activeSpecialist.searchQuery), '_blank', 'noopener,noreferrer')}>
                        <ExternalLink className="mr-2 h-3.5 w-3.5" aria-hidden="true" /> Google Maps
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {embedUrl ? (
                      <iframe title="Nearby doctors" src={embedUrl} width="100%" height="400" style={{ border: 0 }} allowFullScreen loading="lazy" className="rounded-b-xl" />
                    ) : (
                      <div className="h-[400px] bg-muted flex flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground">
                        <p className="text-sm">The map preview isn't available right now.</p>
                        <Button size="sm" onClick={() => window.open(getGoogleMapsSearchUrl(activeSpecialist.searchQuery), '_blank', 'noopener,noreferrer')}>
                          <ExternalLink className="mr-2 h-3.5 w-3.5" aria-hidden="true" /> Find {activeSpecialist.title.toLowerCase()}s on Google Maps
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* Telehealth tab */}
          {activeTab === 'telehealth' && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Book a video consultation with PCOS specialists from home.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {TELEHEALTH_PLATFORMS.map(platform => (
                  <Card key={platform.name}>
                    <CardContent className="p-5">
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-md bg-secondary flex items-center justify-center flex-shrink-0">
                          <Video className="h-5 w-5 text-primary" aria-hidden="true" />
                        </div>
                        <div className="flex-1">
                          <h3 className="font-semibold text-sm">{platform.name}</h3>
                          <p className="text-xs text-muted-foreground mt-0.5 mb-3">{platform.desc}</p>
                          <Button size="sm" variant="outline" className="w-full" onClick={() => window.open(platform.url, '_blank', 'noopener,noreferrer')}>
                            <ExternalLink className="mr-2 h-3.5 w-3.5" aria-hidden="true" /> Book a consultation
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* Reviews tab */}
          {activeTab === 'reviews' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Share and read experiences from other patients.</p>
                <Button size="sm" onClick={() => setShowReviewForm(!showReviewForm)} aria-expanded={showReviewForm}>
                  <PenLine className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" /> Write a review
                </Button>
              </div>

              {showReviewForm && (
                <Card>
                  <CardContent className="pt-4 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <Input maxLength={200} aria-label="Doctor's name (required)" placeholder="Doctor's name (required)" value={reviewForm.doctorName} onChange={e => setReviewForm(p => ({ ...p, doctorName: e.target.value }))} />
                      <Input aria-label="Specialty" placeholder="Specialty (e.g. gynecologist)" value={reviewForm.specialty} onChange={e => setReviewForm(p => ({ ...p, specialty: e.target.value }))} />
                    </div>
                    <Input aria-label="City" placeholder="City" value={reviewForm.location} onChange={e => setReviewForm(p => ({ ...p, location: e.target.value }))} />
                    <div className="flex items-center gap-2" role="group" aria-label="Rating">
                      <span className="text-sm font-medium">Rating</span>
                      {[1, 2, 3, 4, 5].map(n => (
                        <button
                          type="button"
                          key={n}
                          aria-label={`${n} star${n > 1 ? 's' : ''}`}
                          aria-pressed={reviewForm.rating === n}
                          onClick={() => setReviewForm(p => ({ ...p, rating: n }))}
                          className="rounded-md"
                        >
                          <Star className={`h-5 w-5 transition-colors ${n <= reviewForm.rating ? 'fill-primary text-primary' : 'text-muted-foreground/40'}`} aria-hidden="true" />
                        </button>
                      ))}
                      <span className="text-xs text-muted-foreground tabular">{reviewForm.rating} of 5</span>
                    </div>
                    <Textarea
                      value={reviewForm.reviewText}
                      onChange={e => setReviewForm(p => ({ ...p, reviewText: e.target.value }))}
                      placeholder="Share your experience..."
                      aria-label="Your review"
                      maxLength={5000}
                      className="resize-none"
                      rows={3}
                    />
                    {reviewPostError && <p role="alert" className="text-sm text-destructive">{reviewPostError}</p>}
                    <div className="flex justify-end">
                      <Button size="sm" onClick={handlePostReview} disabled={postingReview || !reviewForm.doctorName.trim()}>
                        {postingReview ? 'Posting...' : 'Submit review'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {reviewsLoading ? (
                <Card><CardContent className="py-12 flex items-center justify-center gap-2" role="status"><Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" /><p className="text-sm text-muted-foreground">Loading reviews...</p></CardContent></Card>
              ) : reviewsError && reviews.length === 0 ? (
                <Card><CardContent className="py-12 text-center"><p role="alert" className="text-sm text-destructive">{reviewsError}</p></CardContent></Card>
              ) : reviews.length === 0 ? (
                <Card><CardContent className="py-12 text-center"><p className="text-sm text-muted-foreground">No reviews yet. Be the first to share.</p></CardContent></Card>
              ) : (
                <div className="space-y-3">
                  {reviews.map(review => (
                    <Card key={review.id}>
                      <CardContent className="pt-4 pb-3">
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <h4 className="font-semibold text-sm">{review.doctor_name}</h4>
                            <p className="text-xs text-muted-foreground">
                              {[review.specialty, review.location].filter(Boolean).join(', ')}
                            </p>
                          </div>
                          <div className="flex items-center gap-0.5" role="img" aria-label={`Rated ${review.rating} out of 5`}>
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star key={i} className={`h-3.5 w-3.5 ${i < review.rating ? 'fill-primary text-primary' : 'text-muted-foreground/30'}`} aria-hidden="true" />
                            ))}
                          </div>
                        </div>
                        {review.review_text && <p className="text-sm text-muted-foreground leading-relaxed">{review.review_text}</p>}
                        {review.visit_date && <p className="text-xs text-muted-foreground mt-1.5">Visited {new Date(review.visit_date).toLocaleDateString()}</p>}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* FAQ tab */}
          {activeTab === 'faq' && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground mb-4">Common PCOS questions, with answers personalized to your health profile by AI.</p>
              {FAQ_QUESTIONS.map(question => {
                const isExpanded = expandedFaq === question;
                const isLoading = faqLoading === question;
                return (
                  <Card key={question} className="overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleFaqExpand(question)}
                      aria-expanded={isExpanded}
                      className="w-full text-left p-4 flex items-center justify-between hover:bg-muted/40 transition-colors"
                    >
                      <span className="text-sm font-medium pr-4">{question}</span>
                      {isExpanded ? <ChevronUp className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />}
                    </button>
                    {isExpanded && (
                      <div className="px-4 pb-4 border-t">
                        {isLoading ? (
                          <div className="flex items-center gap-2 py-3" role="status">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                            <span className="text-sm text-muted-foreground">AI is generating a personalized answer...</span>
                          </div>
                        ) : faqErrors[question] || !faqAnswers[question] ? (
                          <div className="pt-3 flex flex-wrap items-center gap-3">
                            <p role="alert" className="text-sm text-destructive">Couldn't load an answer right now.</p>
                            <Button size="sm" variant="outline" onClick={() => loadFaqAnswer(question)}>Try again</Button>
                          </div>
                        ) : (
                          <div className="pt-3">
                            <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{faqAnswers[question]}</p>
                            <p className="text-xs text-muted-foreground mt-2">
                              Personalized to your PCOS profile. Not medical advice.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {/* Disclaimer */}
          <div className="bg-muted/60 p-4 rounded-xl text-center">
            <p className="text-xs text-muted-foreground max-w-2xl mx-auto">
              <strong>Note:</strong> Doctor listings are from Google Maps. CycleSync does not endorse any provider. Always verify credentials.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
