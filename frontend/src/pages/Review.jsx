import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Sparkles, ShieldAlert, ShieldCheck, Shield, FileSearch, Send, RefreshCw, Quote } from 'lucide-react';
import { reviewAPI, documentsAPI } from '../utils/api';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';

const RISK_STYLE = {
  high: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  medium: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  low: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
};

const RISK_ICON = { high: ShieldAlert, medium: Shield, low: ShieldCheck };

const POLL_MS = 2000;

const Review = () => {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [review, setReview] = useState(null);
  const [starting, setStarting] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answers, setAnswers] = useState([]);
  const pollRef = useRef(null);

  const inProgress = review && ['queued', 'running'].includes(review.status);

  const loadReview = useCallback(async () => {
    try {
      const data = await reviewAPI.get(id);
      setReview(data.review);
    } catch (err) {
      if (err.response?.status === 404) setReview(null);
      else toast.error('Could not load the review');
    }
  }, [id]);

  useEffect(() => {
    documentsAPI.getFileById(id).then(setDoc).catch(() => toast.error('Document not found'));
    loadReview();
  }, [id, loadReview]);

  // Poll while the background worker is processing
  useEffect(() => {
    if (!inProgress) return undefined;
    pollRef.current = setInterval(loadReview, POLL_MS);
    return () => clearInterval(pollRef.current);
  }, [inProgress, loadReview]);

  const startReview = async (force = false) => {
    setStarting(true);
    try {
      const data = await reviewAPI.request(id, force);
      setReview(data.review);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not start the review');
    } finally {
      setStarting(false);
    }
  };

  const ask = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3) return;
    setAsking(true);
    try {
      const data = await reviewAPI.ask(id, q);
      setAnswers((prev) => [{ q, ...data }, ...prev]);
      setQuestion('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not answer that');
    } finally {
      setAsking(false);
    }
  };

  const result = review?.status === 'done' ? review.result : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link to="/dashboard" className="inline-flex items-center text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 mb-6">
        <ArrowLeft className="w-4 h-4 mr-1" /> Back to dashboard
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">AI Contract Review</h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">{doc?.title || 'Loading document…'}</p>
        </div>
        {result && (
          <Button variant="outline" onClick={() => startReview(true)} disabled={starting}>
            <RefreshCw className="w-4 h-4 mr-2" /> Re-run review
          </Button>
        )}
      </div>

      {!review && (
        <Card>
          <CardContent className="p-10 text-center">
            <FileSearch className="w-12 h-12 text-blue-500 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">Know what you're signing</h2>
            <p className="text-gray-600 dark:text-gray-400 max-w-xl mx-auto mb-6">
              The review finds key clauses such as payment, termination, liability and non-compete, flags the risky
              ones, and quotes the exact text and page for every finding.
            </p>
            <Button onClick={() => startReview(false)} disabled={starting} className="bg-gradient-to-r from-blue-600 to-purple-600">
              <Sparkles className="w-4 h-4 mr-2" /> {starting ? 'Starting…' : 'Review this contract'}
            </Button>
          </CardContent>
        </Card>
      )}

      {inProgress && (
        <Card>
          <CardContent className="p-10 text-center">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mx-auto mb-4" />
            <p className="font-medium text-gray-900 dark:text-white">
              {review.status === 'queued' ? 'Waiting in queue…' : 'Reading the contract…'}
            </p>
            <p className="text-sm text-gray-500 mt-1">This usually takes 10–30 seconds. You can leave this page.</p>
          </CardContent>
        </Card>
      )}

      {review?.status === 'failed' && (
        <Card className="border-red-200 dark:border-red-900">
          <CardContent className="p-8 text-center">
            <p className="font-medium text-red-700 dark:text-red-400 mb-2">The review failed</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{review.error}</p>
            <Button variant="outline" onClick={() => startReview(true)} disabled={starting}>Try again</Button>
          </CardContent>
        </Card>
      )}

      {result && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-3">
                <CardTitle>{result.overview.documentType}</CardTitle>
                <Badge className={RISK_STYLE[result.overallRisk]}>Overall risk: {result.overallRisk}</Badge>
                {review.cacheHit && <Badge variant="outline">Cached result</Badge>}
              </div>
              {result.overview.parties.length > 0 && (
                <p className="text-sm text-gray-500">{result.overview.parties.join(' · ')}</p>
              )}
            </CardHeader>
            <CardContent>
              <p className="text-gray-700 dark:text-gray-300">{result.overview.summary}</p>
              <p className="text-xs text-gray-400 mt-4">
                {result.stats.clausesFound} of {result.stats.clausesChecked} clause types found · {result.stats.pages} pages ·
                every quote checked against the document
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4">
            {result.clauses.map((c) => {
              const Icon = RISK_ICON[c.risk] || Shield;
              return (
                <Card key={c.key}>
                  <CardContent className="p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <Icon className="w-5 h-5 text-gray-500" />
                        <h3 className="font-semibold text-gray-900 dark:text-white">{c.label}</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">Page {c.page}</Badge>
                        <Badge className={RISK_STYLE[c.risk]}>{c.risk} risk</Badge>
                      </div>
                    </div>
                    <p className="text-gray-700 dark:text-gray-300">{c.summary}</p>
                    <blockquote className="mt-3 border-l-4 border-blue-300 dark:border-blue-700 pl-4 text-sm italic text-gray-600 dark:text-gray-400">
                      “{c.quote}”
                    </blockquote>
                    {c.riskReasons.length > 0 && (
                      <ul className="mt-3 text-sm text-gray-600 dark:text-gray-400 list-disc pl-5 space-y-1">
                        {c.riskReasons.map((r) => <li key={r}>{r}</li>)}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {result.missing.length > 0 && (
            <Card>
              <CardContent className="p-6">
                <h3 className="font-semibold text-gray-900 dark:text-white mb-2">Not found in this document</h3>
                <div className="flex flex-wrap gap-2">
                  {result.missing.map((m) => <Badge key={m} variant="outline">{m}</Badge>)}
                </div>
                <p className="text-xs text-gray-500 mt-3">
                  A missing clause is not always a problem, but a missing liability cap or termination right is worth asking about.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Ask about this contract</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={ask} className="flex gap-2">
                <Input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g. How much notice do I need to give to leave?"
                  maxLength={500}
                />
                <Button type="submit" disabled={asking || question.trim().length < 3}>
                  <Send className="w-4 h-4" />
                </Button>
              </form>
              <div className="mt-4 space-y-4">
                {answers.map((a, i) => (
                  <div key={i} className="rounded-lg bg-gray-50 dark:bg-gray-800/60 p-4">
                    <p className="text-sm font-medium text-gray-900 dark:text-white mb-1">{a.q}</p>
                    {a.answer ? (
                      <>
                        <p className="text-gray-700 dark:text-gray-300">{a.answer}</p>
                        {a.citations.map((c, j) => (
                          <p key={j} className="text-xs text-gray-500 mt-2 flex gap-1">
                            <Quote className="w-3 h-3 mt-0.5 shrink-0" /> “{c.quote}” (page {c.page})
                          </p>
                        ))}
                      </>
                    ) : (
                      <p className="text-gray-500 italic">{a.message}</p>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Review;
