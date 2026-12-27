import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { ArrowLeft, Clock, Maximize2, Minimize2, Monitor, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import api from '../services/api.js';
import { formatMinutes, formatTimeOnly } from '../utils/format.js';
import { ErrorAlert, LoadingState } from '../components/States.jsx';

const playLobbyChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // Browser autoplay guard — silent ignore
  }
};

export default function DisplayBoardPage() {
  const [board, setBoard] = useState(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clock, setClock] = useState(() => new Date());
  const [soundOn, setSoundOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const prevCalledRef = useRef(new Set());
  const soundOnRef = useRef(false);
  soundOnRef.current = soundOn;

  const loadDisplay = useCallback(async () => {
    try {
      const { data } = await api.get('/queue/display');
      const nextBoard = data.data;
      setBoard(nextBoard);
      setError('');

      // Ding when a new token enters Called state
      const currentCalled = new Set();
      let hasNewCall = false;
      for (const svc of nextBoard?.services || []) {
        const codes = svc.calledItems?.map((i) => i.displayCode) || svc.calledCodes || [];
        for (const c of codes) {
          currentCalled.add(c);
          if (prevCalledRef.current.size > 0 && !prevCalledRef.current.has(c)) {
            hasNewCall = true;
          }
        }
      }
      if (hasNewCall && soundOnRef.current) {
        playLobbyChime();
      }
      prevCalledRef.current = currentCalled;
    } catch {
      setError('Unable to reach the live queue server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDisplay();
    const timer = setInterval(() => setClock(new Date()), 1000);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [loadDisplay]);

  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';
    const socket = io(`${socketUrl}/display`, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 20,
    });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('display:updated', () => loadDisplay());
    return () => socket.disconnect();
  }, [loadDisplay]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const title = board?.organizationName || 'QueuePilot';

  return (
    <div className="min-vh-100 qp-auth-bg d-flex flex-column">
      <header className="bg-white border-bottom px-4 py-3 d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="d-flex align-items-center gap-3">
          <div className="qp-brand-mark">
            <Monitor size={20} />
          </div>
          <div>
            <h1 className="h5 fw-bold mb-0">{title} — Live Display</h1>
            <div className="text-secondary small">
              Now Serving Board • {board?.queueDate || 'Today'}
            </div>
          </div>
        </div>

        <div className="d-flex align-items-center gap-2">
          <span
            className="badge rounded-pill d-inline-flex align-items-center gap-1 border"
            style={{
              backgroundColor: connected ? '#f0fdf4' : '#f8fafc',
              color: connected ? '#15803d' : '#64748b',
              borderColor: connected ? '#bbf7d0' : '#e2e8f0',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: connected ? '#16a34a' : '#94a3b8',
              }}
            />
            <span>{connected ? 'Live' : 'Connecting'}</span>
          </span>
          <span className="fw-semibold text-dark d-inline-flex align-items-center gap-1 small px-1">
            <Clock size={15} className="text-primary" />
            <span>{clock.toLocaleTimeString()}</span>
          </span>
          <button
            type="button"
            className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
              soundOn ? 'btn-primary' : 'btn-light border'
            }`}
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              if (next) playLobbyChime();
            }}
            title="Toggle call chime audio"
          >
            {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span className="d-none d-sm-inline">{soundOn ? 'Chime On' : 'Chime Off'}</span>
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm d-inline-flex align-items-center gap-1"
            onClick={toggleFullscreen}
            title="Toggle TV fullscreen mode"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm"
            onClick={loadDisplay}
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>
          {!isFullscreen && (
            <Link to="/login" className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1">
              <ArrowLeft size={14} />
              <span>Portal</span>
            </Link>
          )}
        </div>
      </header>

      <main className="container-fluid p-4 flex-grow-1">
        <ErrorAlert message={error} onDismiss={() => setError('')} />

        {loading ? (
          <LoadingState message="Loading live lobby board..." />
        ) : (
          <div className="row g-4">
            {(board?.services || []).map((svc) => (
              <div key={svc._id} className="col-md-6 col-xl-3">
                <div className="qp-card h-100 d-flex flex-column overflow-hidden shadow-sm">
                  <div className="p-3 border-bottom d-flex align-items-center justify-content-between bg-white">
                    <div>
                      <div className="fw-bold">{svc.name}</div>
                      <div className="text-secondary small">
                        Est. wait: {formatMinutes(svc.estimatedWaitMinutes)}
                      </div>
                    </div>
                    <span className="qp-token-chip">{svc.code}</span>
                  </div>

                  <div className="p-4 text-center flex-grow-1 d-flex flex-column justify-content-center">
                    <div className="text-uppercase text-secondary small fw-semibold mb-2">
                      Now Serving
                    </div>
                    {(svc.servingItems?.length || svc.servingCodes?.length) > 0 ? (
                      <div className="d-flex flex-wrap justify-content-center gap-2 mb-3">
                        {(svc.servingItems || svc.servingCodes.map((c) => ({ displayCode: c, counterLabel: '', staffName: '' }))).map((item) => (
                          <div
                            key={item.displayCode}
                            className="px-3 py-2 rounded-3"
                            style={{ backgroundColor: '#eef2ff', color: '#3730a3' }}
                          >
                            <div className="display-6 fw-bold lh-1">{item.displayCode}</div>
                            {(item.counterLabel || item.staffName) && (
                              <div className="small fw-semibold mt-1">
                                {[item.counterLabel, item.staffName].filter(Boolean).join(' • ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="display-6 fw-bold text-secondary opacity-50 mb-3">—</div>
                    )}

                    {(svc.calledItems?.length || svc.calledCodes?.length) > 0 && (
                      <div className="mb-3">
                        <div className="small fw-semibold text-primary mb-1">Please Proceed</div>
                        <div className="d-flex flex-wrap justify-content-center gap-2">
                          {(svc.calledItems || svc.calledCodes.map((c) => ({ displayCode: c, counterLabel: '', staffName: '' }))).map((item) => (
                            <span key={item.displayCode} className="badge rounded-pill qp-badge-called fs-6 px-3 py-2">
                              {item.displayCode}
                              {item.counterLabel ? ` → ${item.counterLabel}` : ''}
                              {item.staffName ? ` (${item.staffName})` : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="px-3 py-3 border-top bg-light">
                    <div className="d-flex align-items-center justify-content-between small mb-2">
                      <span className="fw-semibold text-secondary">Next Waiting</span>
                      <span className="badge rounded-pill qp-badge-waiting">
                        {svc.waitingCount} waiting
                      </span>
                    </div>
                    {svc.nextWaitingCodes.length > 0 ? (
                      <div className="d-flex flex-wrap gap-1">
                        {svc.nextWaitingCodes.map((code) => (
                          <span key={code} className="badge text-bg-white border text-dark fw-semibold">
                            {code}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-secondary small">Queue empty</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="text-center text-secondary small py-2 border-top bg-white">
        Display shows anonymous token codes only • Last synced {formatTimeOnly(board?.updatedAt)}
      </footer>
    </div>
  );
}
