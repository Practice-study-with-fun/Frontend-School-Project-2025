"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import Link from 'next/link';

type Tab = 'mcq' | 'short' | 'long';

type Mcq = {
  id?: number;
  class_name: string;
  subject: string;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  correct_option: number;
}

type Qa = {
  id?: number;
  class_name: string;
  subject: string;
  question: string;
  answer: string;
}

const API = 'http://127.0.0.1:8000';

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('mcq');
  const [classNameValue, setClassNameValue] = useState('nine');
  const [subject, setSubject] = useState('bangla');

  const [list, setList] = useState<(Mcq | Qa)[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string|null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'checking' | 'connected' | 'failed'>('checking');

  const endpoint = useMemo(() => {
    if (tab === 'mcq') return `${API}/mcq/question/`;
    if (tab === 'short') return `${API}/short/question/`;
    return `${API}/long/question/`;
  }, [tab]);

  // Check backend connection
  const checkConnection = useCallback(async () => {
    setConnectionStatus('checking');
    try {
      const res = await fetch(`${API}/mcq/question/?class_name=test&subject=test`, { 
        cache: 'no-store',
        signal: AbortSignal.timeout(5000) // 5 second timeout
      });
      setConnectionStatus(res.ok ? 'connected' : 'failed');
    } catch (e) {
      console.error('Backend connection failed:', e);
      setConnectionStatus('failed');
    }
  }, []);

  const fetchList = useCallback(async () => {
    if (connectionStatus !== 'connected') return;
    
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${endpoint}?class_name=${encodeURIComponent(classNameValue)}&subject=${encodeURIComponent(subject)}`, { 
        cache: 'no-store',
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      const data = await res.json();
      setList(Array.isArray(data) ? data : []);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      setError(`Failed to fetch data: ${message}`);
      setList([]);
    } finally {
      setLoading(false);
    }
  }, [endpoint, classNameValue, subject, connectionStatus]);

  useEffect(() => { 
    checkConnection(); 
  }, [checkConnection]);

  useEffect(() => { 
    if (connectionStatus === 'connected') {
      fetchList(); 
    }
  }, [tab, classNameValue, subject, fetchList, connectionStatus]);

  const createItem = async (data: Mcq | Qa) => {
    try {
      const res = await fetch(endpoint, { 
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      await fetchList();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      alert(`Create failed: ${message}`);
    }
  };

  const deleteItem = async (id: number) => {
    if (!confirm('Are you sure you want to delete this item?')) return;
    
    try {
      const res = await fetch(`${endpoint}${id}/`, { 
        method: 'DELETE',
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      await fetchList();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      alert(`Delete failed: ${message}`);
    }
  };

  // Simple forms
  const [mcqForm, setMcqForm] = useState<Mcq>({ 
    class_name: 'nine', 
    subject: 'bangla', 
    question: '', 
    option1: '', 
    option2: '', 
    option3: '', 
    option4: '', 
    correct_option: 1 
  });
  const [qaForm, setQaForm] = useState<Qa>({ 
    class_name: 'nine', 
    subject: 'bangla', 
    question: '', 
    answer: '' 
  });
  const [genTopic, setGenTopic] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const handleAIGenerate = async () => {
    if (!genTopic.trim()) {
      alert('Please enter a topic/chapter for AI generation');
      return;
    }
    
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai', { 
        method:'POST', 
        headers:{'Content-Type':'application/json'}, 
        body: JSON.stringify({ 
          mode:'generate_questions', 
          prompt: `class: ${classNameValue}, subject: ${subject}, topic: ${genTopic}` 
        }),
        signal: AbortSignal.timeout(45000) // 45 seconds for AI
      });
      
      if(!res.ok) { 
        const errorText = await res.text();
        throw new Error(`AI API failed: ${res.status} ${res.statusText} - ${errorText}`);
      }
      
      const data = await res.json();
      console.log('AI Response:', data); // Debug log
      
      const q = data?.questions || {};
      let savedCount = 0;
      let errors = [];
      
      // Save MCQs
      if (Array.isArray(q.mcq) && q.mcq.length > 0) {
        console.log(`Saving ${q.mcq.length} MCQ questions...`);
        for (const [index, m] of q.mcq.entries()) {
          try {
            if (!m.question || !m.options || !Array.isArray(m.options) || m.options.length < 4) {
              console.warn(`MCQ ${index + 1} has invalid structure:`, m);
              continue;
            }
            
            const payload = {
              class_name: classNameValue,
              subject,
              question: m.question.trim(),
              option1: m.options[0]?.trim() || '',
              option2: m.options[1]?.trim() || '',
              option3: m.options[2]?.trim() || '',
              option4: m.options[3]?.trim() || '',
              correct_option: (typeof m.correct_index === 'number' && m.correct_index >= 0 && m.correct_index <= 3) 
                ? m.correct_index + 1 : 1
            };
            
            console.log(`Saving MCQ ${index + 1}:`, payload);
            
            const r = await fetch(`${API}/mcq/question/`, { 
              method:'POST', 
              headers:{'Content-Type':'application/json'}, 
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(15000)
            });
            
            if(r.ok) {
              savedCount++;
              console.log(`MCQ ${index + 1} saved successfully`);
            } else {
              const errorText = await r.text();
              errors.push(`MCQ ${index + 1}: ${r.status} ${errorText}`);
            }
          } catch (e) {
            const error = `MCQ ${index + 1}: ${e instanceof Error ? e.message : 'Unknown error'}`;
            console.warn(error);
            errors.push(error);
          }
        }
      }
      
      // Save shorts
      if (Array.isArray(q.short) && q.short.length > 0) {
        console.log(`Saving ${q.short.length} short questions...`);
        for (const [index, s] of q.short.entries()) {
          try {
            if (!s.question || !s.answer) {
              console.warn(`Short question ${index + 1} has invalid structure:`, s);
              continue;
            }
            
            const payload = { 
              class_name: classNameValue, 
              subject, 
              question: s.question.trim(), 
              answer: s.answer.trim() 
            };
            
            console.log(`Saving Short ${index + 1}:`, payload);
            
            const r = await fetch(`${API}/short/question/`, { 
              method:'POST', 
              headers:{'Content-Type':'application/json'}, 
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(15000)
            });
            
            if(r.ok) {
              savedCount++;
              console.log(`Short question ${index + 1} saved successfully`);
            } else {
              const errorText = await r.text();
              errors.push(`Short ${index + 1}: ${r.status} ${errorText}`);
            }
          } catch (e) {
            const error = `Short ${index + 1}: ${e instanceof Error ? e.message : 'Unknown error'}`;
            console.warn(error);
            errors.push(error);
          }
        }
      }
      
      // Save longs
      if (Array.isArray(q.long) && q.long.length > 0) {
        console.log(`Saving ${q.long.length} long questions...`);
        for (const [index, l] of q.long.entries()) {
          try {
            if (!l.question || !l.answer) {
              console.warn(`Long question ${index + 1} has invalid structure:`, l);
              continue;
            }
            
            const payload = { 
              class_name: classNameValue, 
              subject, 
              question: l.question.trim(), 
              answer: l.answer.trim() 
            };
            
            console.log(`Saving Long ${index + 1}:`, payload);
            
            const r = await fetch(`${API}/long/question/`, { 
              method:'POST', 
              headers:{'Content-Type':'application/json'}, 
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(15000)
            });
            
            if(r.ok) {
              savedCount++;
              console.log(`Long question ${index + 1} saved successfully`);
            } else {
              const errorText = await r.text();
              errors.push(`Long ${index + 1}: ${r.status} ${errorText}`);
            }
          } catch (e) {
            const error = `Long ${index + 1}: ${e instanceof Error ? e.message : 'Unknown error'}`;
            console.warn(error);
            errors.push(error);
          }
        }
      }
      
      // Show results
      const totalGenerated = (q.mcq?.length || 0) + (q.short?.length || 0) + (q.long?.length || 0);
      let message = `AI generation complete!\n\nGenerated: ${totalGenerated} questions\nSaved: ${savedCount} questions`;
      
      if (errors.length > 0) {
        message += '\n\nErrors (' + errors.length + '):\n' + errors.slice(0, 5).join('\n');
        if (errors.length > 5) {
          message += '\n... and ' + (errors.length - 5) + ' more errors (check console for details)';
        }
        console.error('Save errors:', errors);
      }
      
      alert(message);
      await fetchList();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      console.error('AI generation failed:', e);
      alert(`AI generation failed: ${message}`);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-theme-gradient transition-colors duration-300">
      {/* Header */}
      <header className="bg-theme-card border-b border-gray-200/50 dark:border-gray-700/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Link href="/" className="btn btn-ghost btn-sm">
                ← Back to Home
              </Link>
              <div>
                <h1 className="text-xl font-bold text-gray-900 dark:text-white">Admin Panel</h1>
                <p className="text-xs text-gray-600 dark:text-gray-400">Question Management System</p>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              {/* Connection Status */}
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${
                  connectionStatus === 'connected' ? 'bg-green-500' : 
                  connectionStatus === 'checking' ? 'bg-yellow-500' : 'bg-red-500'
                }`}></div>
                <span className="text-xs text-gray-600 dark:text-gray-400">
                  {connectionStatus === 'connected' ? 'Backend Connected' : 
                   connectionStatus === 'checking' ? 'Checking...' : 'Backend Offline'}
                </span>
              </div>
              <ThemeToggle size="md" />
            </div>
          </div>
        </div>
      </header>

      <main className="px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-7xl mx-auto">
          {/* Backend Connection Alert */}
          {connectionStatus === 'failed' && (
            <div className="glass-card p-4 mb-6 border-l-4 border-red-500">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-red-600 dark:text-red-400">Backend Connection Failed</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                    Unable to connect to the backend server at {API}. Please ensure the Django server is running.
                  </p>
                </div>
                <button 
                  onClick={checkConnection}
                  className="btn btn-secondary btn-sm"
                >
                  Retry Connection
                </button>
              </div>
            </div>
          )}

          {/* Tab Navigation */}
          <div className="flex flex-wrap gap-2 mb-6">
            <button 
              className={`btn ${tab === 'mcq' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('mcq')}
            >
              📝 MCQ Questions
            </button>
            <button 
              className={`btn ${tab === 'short' ? 'btn-success' : 'btn-secondary'}`}
              onClick={() => setTab('short')}
            >
              ✍️ Short Questions
            </button>
            <button 
              className={`btn ${tab === 'long' ? 'btn-warning' : 'btn-secondary'}`}
              onClick={() => setTab('long')}
            >
              📄 Long Questions
            </button>
          </div>

          {/* Filters */}
          <div className="glass-card p-6 mb-6">
            <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">Filters</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Class
                </label>
                <input 
                  className="input-modern w-full" 
                  placeholder="nine, ten, etc." 
                  value={classNameValue} 
                  onChange={e => setClassNameValue(e.target.value)} 
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Subject
                </label>
                <input 
                  className="input-modern w-full" 
                  placeholder="bangla, math, english, etc." 
                  value={subject} 
                  onChange={e => setSubject(e.target.value)} 
                />
              </div>
              <div className="flex items-end">
                <button 
                  onClick={fetchList}
                  disabled={connectionStatus !== 'connected' || loading}
                  className="btn btn-primary w-full"
                >
                  {loading ? 'Loading...' : '🔍 Apply Filter'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Question List */}
            <div className="glass-card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                  {tab === 'mcq' ? 'MCQ Questions' : tab === 'short' ? 'Short Questions' : 'Long Questions'}
                </h2>
                <span className="text-sm text-gray-600 dark:text-gray-400">
                  {list.length} items
                </span>
              </div>
              
              {loading && (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                  <span className="ml-2 text-gray-600 dark:text-gray-300">Loading...</span>
                </div>
              )}
              
              {error && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-4">
                  <p className="text-red-600 dark:text-red-400 text-sm">{error}</p>
                </div>
              )}
              
              <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
                {list.map((item: Mcq | Qa) => (
                  <div key={item.id} className="glass-card p-4 border border-gray-200/20 dark:border-gray-700/20">
                    <div className="font-semibold text-gray-900 dark:text-white mb-2 break-words">
                      {item.question}
                    </div>
                    <div className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                      📚 {item.class_name} • 📖 {item.subject}
                    </div>
                    
                    {tab === 'mcq' && 'option1' in item && (
                      <div className="mb-3">
                        <div className="grid grid-cols-1 gap-1 text-sm">
                          <div className={`p-2 rounded ${item.correct_option === 1 ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300' : 'bg-gray-50 dark:bg-gray-800/50'}`}>
                            A) {item.option1}
                          </div>
                          <div className={`p-2 rounded ${item.correct_option === 2 ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300' : 'bg-gray-50 dark:bg-gray-800/50'}`}>
                            B) {item.option2}
                          </div>
                          <div className={`p-2 rounded ${item.correct_option === 3 ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300' : 'bg-gray-50 dark:bg-gray-800/50'}`}>
                            C) {item.option3}
                          </div>
                          <div className={`p-2 rounded ${item.correct_option === 4 ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300' : 'bg-gray-50 dark:bg-gray-800/50'}`}>
                            D) {item.option4}
                          </div>
                        </div>
                      </div>
                    )}
                    
                    {tab !== 'mcq' && 'answer' in item && (
                      <div className="mb-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                        <div className="text-sm font-medium text-blue-800 dark:text-blue-300 mb-1">Answer:</div>
                        <div className="text-sm text-blue-700 dark:text-blue-200 break-words">{item.answer}</div>
                      </div>
                    )}
                    
                    <div className="flex justify-end">
                      <button 
                        onClick={() => item.id && deleteItem(item.id)}
                        className="btn btn-danger btn-sm"
                      >
                        🗑️ Delete
                      </button>
                    </div>
                  </div>
                ))}
                
                {list.length === 0 && !loading && (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                    <div className="text-4xl mb-2">📝</div>
                    <p>No questions found. Create some using the form on the right.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Create Form */}
            <div className="glass-card p-6">
              <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white">
                Create New {tab === 'mcq' ? 'MCQ' : tab === 'short' ? 'Short Question' : 'Long Question'}
              </h2>
              
              {/* AI Generation */}
              <div className="mb-6 p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg border border-purple-200 dark:border-purple-800">
                <h3 className="font-semibold text-purple-800 dark:text-purple-300 mb-2">🤖 AI Question Generator</h3>
                <div className="space-y-3">
                  <input 
                    className="input-modern w-full" 
                    placeholder="Enter topic/chapter (e.g., 'Photosynthesis', 'বাংলা ব্যাকরণ')" 
                    value={genTopic} 
                    onChange={e => setGenTopic(e.target.value)} 
                  />
                  <button 
                    onClick={handleAIGenerate}
                    disabled={aiLoading || connectionStatus !== 'connected' || !genTopic.trim()}
                    className="btn btn-secondary w-full"
                  >
                    {aiLoading ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2"></div>
                        Generating Questions...
                      </>
                    ) : (
                      '✨ AI Generate & Save All Types'
                    )}
                  </button>
                </div>
              </div>
              
              {/* Manual Form */}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-6">
                <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-4">Manual Entry</h3>
                
                {tab === 'mcq' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Class</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="nine, ten" 
                          value={mcqForm.class_name} 
                          onChange={e => setMcqForm({...mcqForm, class_name: e.target.value})} 
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Subject</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="bangla, math" 
                          value={mcqForm.subject} 
                          onChange={e => setMcqForm({...mcqForm, subject: e.target.value})} 
                        />
                      </div>
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Question</label>
                      <textarea 
                        className="input-modern w-full min-h-[80px]" 
                        placeholder="Enter the question..." 
                        value={mcqForm.question} 
                        onChange={e => setMcqForm({...mcqForm, question: e.target.value})} 
                      />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Option A</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="First option" 
                          value={mcqForm.option1} 
                          onChange={e => setMcqForm({...mcqForm, option1: e.target.value})} 
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Option B</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="Second option" 
                          value={mcqForm.option2} 
                          onChange={e => setMcqForm({...mcqForm, option2: e.target.value})} 
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Option C</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="Third option" 
                          value={mcqForm.option3} 
                          onChange={e => setMcqForm({...mcqForm, option3: e.target.value})} 
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Option D</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="Fourth option" 
                          value={mcqForm.option4} 
                          onChange={e => setMcqForm({...mcqForm, option4: e.target.value})} 
                        />
                      </div>
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Correct Answer</label>
                      <select 
                        className="input-modern w-full" 
                        value={mcqForm.correct_option} 
                        onChange={e => setMcqForm({...mcqForm, correct_option: Number(e.target.value)})}
                      >
                        <option value={1}>A (Option 1)</option>
                        <option value={2}>B (Option 2)</option>
                        <option value={3}>C (Option 3)</option>
                        <option value={4}>D (Option 4)</option>
                      </select>
                    </div>
                    
                    <button 
                      onClick={() => createItem(mcqForm)}
                      disabled={connectionStatus !== 'connected'}
                      className="btn btn-primary w-full"
                    >
                      ➕ Create MCQ Question
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Class</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="nine, ten" 
                          value={qaForm.class_name} 
                          onChange={e => setQaForm({...qaForm, class_name: e.target.value})} 
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Subject</label>
                        <input 
                          className="input-modern w-full" 
                          placeholder="bangla, math" 
                          value={qaForm.subject} 
                          onChange={e => setQaForm({...qaForm, subject: e.target.value})} 
                        />
                      </div>
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Question</label>
                      <textarea 
                        className="input-modern w-full min-h-[80px]" 
                        placeholder="Enter the question..." 
                        value={qaForm.question} 
                        onChange={e => setQaForm({...qaForm, question: e.target.value})} 
                      />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Answer</label>
                      <textarea 
                        className="input-modern w-full min-h-[120px]" 
                        placeholder="Enter the answer..." 
                        value={qaForm.answer} 
                        onChange={e => setQaForm({...qaForm, answer: e.target.value})} 
                      />
                    </div>
                    
                    <button 
                      onClick={() => createItem(qaForm)}
                      disabled={connectionStatus !== 'connected'}
                      className={`btn w-full ${tab === 'short' ? 'btn-success' : 'btn-warning'}`}
                    >
                      ➕ Create {tab === 'short' ? 'Short' : 'Long'} Question
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}