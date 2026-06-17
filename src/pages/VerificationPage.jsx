import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { DEFAULT_DESIGN, downloadSingleCertificatePdf } from '../lib/certificateExport';

function VerificationPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const codeParam = searchParams.get('code');

  const [inputCode, setInputCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [participant, setParticipant] = useState(null);
  const [designSettings, setDesignSettings] = useState(DEFAULT_DESIGN);

  useEffect(() => {
    if (codeParam) {
      verifyCertificateCode(codeParam);
    } else {
      setParticipant(null);
      setError(null);
    }
  }, [codeParam]);

  // Fetch certificate settings dynamically based on the verified participant's project/batch details
  useEffect(() => {
    async function loadSettings() {
      if (!participant) return;
      try {
        const batchKey = `batch:${participant.project_code}:${participant.batch}`;
        const { data, error } = await supabase
          .from('certificate_settings')
          .select('settings')
          .eq('key', batchKey)
          .maybeSingle();

        if (!error && data && data.settings) {
          setDesignSettings({ ...DEFAULT_DESIGN, ...data.settings });
        } else {
          // Fallback to default
          const { data: defaultData, error: defaultError } = await supabase
            .from('certificate_settings')
            .select('settings')
            .eq('key', 'default')
            .maybeSingle();
          
          if (!defaultError && defaultData && defaultData.settings) {
            setDesignSettings({ ...DEFAULT_DESIGN, ...defaultData.settings });
          } else {
            setDesignSettings(DEFAULT_DESIGN);
          }
        }
      } catch (err) {
        console.warn('Could not load certificate settings, using defaults.', err);
        setDesignSettings(DEFAULT_DESIGN);
      }
    }
    loadSettings();
  }, [participant]);

  const verifyCertificateCode = async (code) => {
    setLoading(true);
    setError(null);
    setParticipant(null);
    
    try {
      const cleanCode = String(code).trim();
      const { data, error } = await supabase
        .from('standalone_certificates')
        .select('*')
        .eq('certificate_id', cleanCode)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setParticipant(data);
      } else {
        setError('The scanned certificate ID is not registered or has been revoked.');
      }
    } catch (err) {
      console.error('Database query error:', err);
      setError('An error occurred while verifying the certificate. Please check your internet connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (inputCode.trim()) {
      navigate(`/verify?code=${inputCode.trim()}`);
    }
  };

  const handleDownload = async () => {
    if (!participant) return;
    setLoading(true);
    try {
      await downloadSingleCertificatePdf(participant, designSettings);
    } catch (err) {
      alert('Failed to generate PDF: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="verification-portal">
      <div className="verification-card">
        {loading ? (
          <div>
            <div className="loading-spinner"></div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Querying secure ledger...
            </p>
          </div>
        ) : error ? (
          <div>
            <div className="verification-icon invalid">❌</div>
            <h1 style={{ fontSize: '1.6rem', marginBottom: '8px' }}>Verification Failed</h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '24px', lineHeight: '1.4' }}>
              {error}
            </p>
            <button className="btn btn-secondary" onClick={() => navigate('/verify')} style={{ width: '100%' }}>
              🔍 Verify Another Certificate
            </button>
          </div>
        ) : participant ? (
          <div>
            <div className="verification-icon valid">✓</div>
            <h1 style={{ fontSize: '1.6rem', marginBottom: '4px' }}>Certificate Verified</h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '24px' }}>
              This certificate is authentic and was officially issued by Triangle Génération Humanitaire (TGH).
            </p>

            <div className="verification-details">
              <div className="verification-row">
                <span className="verification-label">Recipient Name</span>
                <span className="verification-val" style={{ fontWeight: '700', color: 'var(--primary)' }}>
                  {participant.participant_name}
                </span>
              </div>
              <div className="verification-row">
                <span className="verification-label">Project Code</span>
                <span className="verification-val">{participant.project_code}</span>
              </div>
              <div className="verification-row">
                <span className="verification-label">Training / Batch</span>
                <span className="verification-val">{participant.batch}</span>
              </div>
              <div className="verification-row">
                <span className="verification-label">Facilitator</span>
                <span className="verification-val">{participant.facilitator}</span>
              </div>
              <div className="verification-row">
                <span className="verification-label">Certificate ID</span>
                <span className="verification-val" style={{ fontFamily: 'monospace', fontWeight: '700' }}>
                  {participant.certificate_id}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button className="btn btn-primary" onClick={handleDownload} style={{ width: '100%', justifyContent: 'center' }}>
                📥 Download Official PDF
              </button>
              <button className="btn btn-secondary" onClick={() => navigate('/verify')} style={{ width: '100%', justifyContent: 'center' }}>
                🔍 Verify Another Code
              </button>
            </div>
          </div>
        ) : (
          <div>
            <img src="/logo.png" alt="TGH Logo" style={{ height: '70px', width: 'auto', objectFit: 'contain', marginBottom: '20px' }} />
            <h1 style={{ fontSize: '1.6rem', marginBottom: '8px' }}>TGH Certificate Verification</h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '24px', lineHeight: '1.4' }}>
              Enter the Certificate ID code printed at the bottom of your certificate to verify its authenticity.
            </p>

            <form onSubmit={handleManualSubmit}>
              <div className="form-group" style={{ textAlign: 'left' }}>
                <label>Certificate ID</label>
                <input
                  type="text"
                  placeholder="e.g., TGH-KU50-0001"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  className="form-input"
                  style={{ textTransform: 'uppercase', textAlign: 'center', fontWeight: '700', fontSize: '1.1rem', letterSpacing: '1px' }}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                🔍 Verify Authenticity
              </button>
            </form>
          </div>
        )}

        <div style={{ marginTop: '32px', paddingTop: '16px', borderTop: '1px solid var(--border-color)', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          <strong>Triangle Génération Humanitaire (TGH)</strong>
          <div style={{ marginTop: '2px' }}>Secure Trainings Ledger Platform</div>
        </div>
      </div>
    </div>
  );
}

export default VerificationPage;
