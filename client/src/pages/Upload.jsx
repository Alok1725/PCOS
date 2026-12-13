import { useState, useCallback, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { UploadCloud, File, Image as ImageIcon, Loader2, CheckCircle2, Check } from 'lucide-react';
import { api } from '../lib/api';

export default function UploadPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type');
  // 'usg', 'blood', or 'both' (an unknown value would otherwise hide both dropzones)
  const initialType = typeParam === 'usg' || typeParam === 'blood' ? typeParam : 'both';

  const [usgFile, setUsgFile] = useState(null);
  const [bloodFile, setBloodFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // The analysis needs a saved profile (age, cycle, symptoms); the API returns
  // 404 "User profile not found" without one, so check up front.
  const [profileMissing, setProfileMissing] = useState(false);
  useEffect(() => {
    if (!user) return;
    let active = true;
    api.get(`/api/profile/${user.id}`)
      .then(p => { if (active) setProfileMissing(!p || !p.id); })
      .catch(() => {});
    return () => { active = false; };
  }, [user]);

  // Reports already uploaded in this visit, keyed by file, so retrying after a
  // failed analysis doesn't upload (and store) the same file twice.
  const uploadedRef = useRef(new Map());

  const onDropUsg = useCallback(acceptedFiles => {
    if (acceptedFiles?.length > 0) { setUsgFile(acceptedFiles[0]); setErrorMsg(''); }
  }, []);

  const onDropBlood = useCallback(acceptedFiles => {
    if (acceptedFiles?.length > 0) { setBloodFile(acceptedFiles[0]); setErrorMsg(''); }
  }, []);

  // Wrong type or too large: say so instead of silently ignoring the drop
  const onDropRejected = useCallback(rejections => {
    const code = rejections?.[0]?.errors?.[0]?.code;
    setErrorMsg(code === 'file-too-large'
      ? 'That file is larger than 10 MB. Please upload a smaller file.'
      : code === 'too-many-files'
        ? 'Please upload one file at a time.'
        : 'That file type isn\'t supported. Please upload a PDF, JPG, PNG or WEBP file.');
  }, []);

  const ACCEPT = { 'application/pdf': [], 'image/jpeg': [], 'image/png': [], 'image/webp': [] };
  const MAX_SIZE = 10 * 1024 * 1024;

  const { getRootProps: getUsgProps, getInputProps: getUsgInput } = useDropzone({
    onDrop: onDropUsg,
    onDropRejected,
    accept: ACCEPT,
    maxSize: MAX_SIZE,
    maxFiles: 1,
    disabled: loading,
  });

  const { getRootProps: getBloodProps, getInputProps: getBloodInput } = useDropzone({
    onDrop: onDropBlood,
    onDropRejected,
    accept: ACCEPT,
    maxSize: MAX_SIZE,
    maxFiles: 1,
    disabled: loading,
  });

  const uploadReport = async (file, reportType) => {
    const cached = uploadedRef.current.get(file);
    if (cached) return cached;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('reportType', reportType);
    const res = await api.upload('/api/upload/report', formData);
    if (!res?.reportId) throw new Error('The upload did not return a report. Please try again.');
    uploadedRef.current.set(file, res.reportId);
    return res.reportId;
  };

  const handleUploadAndAnalyze = async () => {
    if ((!usgFile && !bloodFile) || loading) return;
    setLoading(true);
    setErrorMsg('');

    try {
      let usgReportId = null;
      let bloodReportId = null;

      // 1. Upload USG
      if (usgFile) {
        setStatusMsg('Uploading ultrasound image...');
        usgReportId = await uploadReport(usgFile, 'ultrasound');
      }

      // 2. Upload Blood Report
      if (bloodFile) {
        setStatusMsg('Uploading blood report...');
        bloodReportId = await uploadReport(bloodFile, 'blood_test');
      }

      // 3. Analyze
      setStatusMsg('Running AI analysis. This may take a minute...');
      const analyzeRes = await api.post('/api/analyze', { usgReportId, bloodReportId });

      if (analyzeRes?.assessment?.id) {
        setStatusMsg('Analysis complete! Redirecting...');
        setTimeout(() => navigate(`/results/${analyzeRes.assessment.id}`), 1000);
      } else {
        throw new Error(analyzeRes?.error || 'Analysis returned no assessment ID');
      }

    } catch (err) {
      console.error('Upload process error:', err);
      if (err.status === 404 && /profile/i.test(err.message || '')) {
        setProfileMissing(true);
        setErrorMsg('Please complete your profile first. The analysis uses your age, cycle history and symptoms.');
      } else {
        setErrorMsg(err.message || 'An error occurred during upload or analysis.');
      }
      setLoading(false);
    }
  };

  const removeUsg = (e) => { e.stopPropagation(); setUsgFile(null); setErrorMsg(''); };
  const removeBlood = (e) => { e.stopPropagation(); setBloodFile(null); setErrorMsg(''); };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-4 md:p-8 md:ml-0 pb-20 md:pb-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="mb-8">
            <h1 className="font-display text-3xl font-semibold tracking-tight mb-2">Upload reports</h1>
            <p className="text-muted-foreground">
              Please provide clear, readable images or PDFs for accurate AI extraction.
            </p>
          </div>

          {profileMissing && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border border-warning/40 bg-warning/10 px-4 py-3">
              <p className="text-sm">Complete your profile before analyzing a report. The AI uses your age, cycle history and symptoms.</p>
              <Button asChild size="sm" className="shrink-0"><Link to="/onboarding">Complete profile</Link></Button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

            {/* USG Dropzone */}
            {(initialType === 'both' || initialType === 'usg') && (
              <Card className="border-2 border-dashed overflow-hidden hover:border-primary/50 transition-colors">
                <CardContent className="p-0">
                  <div {...getUsgProps()} className="flex flex-col items-center justify-center p-8 h-64 cursor-pointer text-center hover:bg-secondary/50 transition-colors">
                    <input {...getUsgInput()} />
                    {usgFile ? (
                      <div className="flex flex-col items-center space-y-3">
                        <CheckCircle2 className="h-10 w-10 text-success" aria-hidden="true" />
                        <p className="text-xs text-success font-medium">File added</p>
                        <p className="font-medium text-sm w-48 truncate">{usgFile.name}</p>
                        <Button variant="outline" size="sm" onClick={removeUsg}>Remove</Button>
                      </div>
                    ) : (
                      <>
                        <div className="p-4 bg-secondary rounded-full mb-4">
                          <ImageIcon className="h-8 w-8 text-primary" aria-hidden="true" />
                        </div>
                        <p className="font-medium">Ultrasound (USG) Image</p>
                        <p className="text-xs text-muted-foreground mt-1">Upload scan image or radiologist report</p>
                        <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1"><Check className="h-3 w-3 text-primary" aria-hidden="true" /> AI vision can read raw ultrasound scans</p>
                        <p className="text-xs text-muted-foreground mt-1">PDF, JPG or PNG</p>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Blood Dropzone */}
            {(initialType === 'both' || initialType === 'blood') && (
              <Card className="border-2 border-dashed overflow-hidden hover:border-primary/50 transition-colors">
                <CardContent className="p-0">
                  <div {...getBloodProps()} className="flex flex-col items-center justify-center p-8 h-64 cursor-pointer text-center hover:bg-secondary/50 transition-colors">
                    <input {...getBloodInput()} />
                    {bloodFile ? (
                      <div className="flex flex-col items-center space-y-3">
                        <CheckCircle2 className="h-10 w-10 text-success" aria-hidden="true" />
                        <p className="text-xs text-success font-medium">File added</p>
                        <p className="font-medium text-sm w-48 truncate">{bloodFile.name}</p>
                        <Button variant="outline" size="sm" onClick={removeBlood}>Remove</Button>
                      </div>
                    ) : (
                      <>
                        <div className="p-4 bg-secondary rounded-full mb-4">
                          <File className="h-8 w-8 text-primary" aria-hidden="true" />
                        </div>
                        <p className="font-medium">Blood Test Report</p>
                        <p className="text-xs text-muted-foreground mt-1">Drag & drop or click to select</p>
                        <p className="text-xs text-muted-foreground mt-2">PDF, JPG or PNG</p>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

          </div>

          {errorMsg && (
            <div role="alert" className="p-4 bg-destructive/10 text-destructive rounded-md text-sm font-medium border border-destructive/20">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col items-center justify-center pt-8 border-t space-y-4">
            <Button 
              size="lg" 
              className="w-full max-w-sm h-12 text-base" 
              disabled={(!usgFile && !bloodFile) || loading}
              onClick={handleUploadAndAnalyze}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
                  Processing...
                </>
              ) : (
                'Analyze reports'
              )}
            </Button>
            
            {loading && statusMsg && (
              <p role="status" className="text-sm text-primary font-medium">{statusMsg}</p>
            )}
            
            <p className="text-xs text-muted-foreground flex items-center gap-1 mt-4">
              <UploadCloud className="h-3 w-3" aria-hidden="true" />
              Secure, encrypted upload. Medical disclaimer applies.
            </p>
          </div>

        </div>
      </main>
    </div>
  );
}
