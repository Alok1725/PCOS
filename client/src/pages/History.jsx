import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Calendar } from 'lucide-react';

import { api } from '../lib/api';

// Display labels for assessment risk levels, matching the dashboard
const RISK_LABELS = {
  none: 'No PCOS indicators',
  at_risk: 'At risk',
  pcos_positive: 'PCOS indicators found',
};

export default function History() {
  const { user } = useAuth();
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const data = await api.get(`/api/assessments/${user.id}`);
        setAssessments(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load history', err);
        setError("Couldn't load your assessment history. Please refresh to try again.");
      } finally {
        setLoading(false);
      }
    };
    if (user) fetchHistory();
  }, [user]);

  const getRiskColor = (level) => {
    switch (level) {
      case 'pcos_positive': return 'destructive';
      case 'at_risk': return 'warning';
      case 'none': return 'success';
      default: return 'outline';
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto w-full p-4 md:p-8 pb-24 md:pb-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">Assessment history</h1>
            <p className="text-muted-foreground">View your past AI screening results and track your health journey.</p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                 <Calendar className="h-5 w-5 text-primary" aria-hidden="true" />
                 Past reports
              </CardTitle>
              <CardDescription>All your historical uploads and assessments</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {loading ? (
                <div className="animate-pulse space-y-4">
                  {[1,2,3].map(i => <div key={i} className="h-16 bg-muted rounded-md" />)}
                </div>
              ) : error ? (
                 <div role="alert" className="text-center py-12 text-destructive">
                   {error}
                 </div>
              ) : assessments.length === 0 ? (
                 <div className="text-center py-12 text-muted-foreground space-y-4">
                   <p>No assessments yet. Upload a blood test or ultrasound report to get your first screening.</p>
                   <Button asChild size="sm">
                     <Link to="/upload">Upload a report</Link>
                   </Button>
                 </div>
              ) : (
                <div className="space-y-3">
                  {assessments.map(assessment => (
                    <div 
                      key={assessment.id} 
                      className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-3">
                          <span className="font-semibold">
                            {new Date(assessment.created_at).toLocaleDateString(undefined, {
                              year: 'numeric', month: 'long', day: 'numeric'
                            })}
                          </span>
                          <Badge variant={getRiskColor(assessment.risk_level)}>
                            {RISK_LABELS[assessment.risk_level] || assessment.risk_level?.replace('_', ' ')}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">
                           {[assessment.blood_report && 'Blood report', assessment.usg_report && 'Ultrasound'].filter(Boolean).join(', ')}
                           {typeof assessment.risk_score === 'number' && (
                             <span className="tabular">{assessment.blood_report || assessment.usg_report ? ' · ' : ''}Score {assessment.risk_score}/100</span>
                           )}
                        </div>
                      </div>
                      
                      <Button asChild variant="ghost" size="sm">
                        <Link to={`/results/${assessment.id}`}>
                          View results
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
