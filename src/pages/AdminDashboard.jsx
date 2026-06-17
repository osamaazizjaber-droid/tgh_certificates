import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { DEFAULT_DESIGN, buildCertHtmlString, downloadSingleCertificatePdf, waitForImages } from '../lib/certificateExport';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas';

function AdminDashboard() {
  const handleSignOut = async () => {
    if (window.confirm('Are you sure you want to sign out?')) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        alert('Error signing out: ' + error.message);
      }
    }
  };

  const [activeTab, setActiveTab] = useState('designer'); // 'designer' or 'participants'

  // ==========================================
  // DESIGNER STATE (Fully Dynamic Configuration)
  // ==========================================
  const [design, setDesign] = useState(() => {
    const saved = localStorage.getItem('tgh_cert_design');
    return saved ? JSON.parse(saved) : DEFAULT_DESIGN;
  });
  const [saveStatus, setSaveStatus] = useState('');

  // Selected Template target ('default' or 'batch:PROJECT:BATCH')
  const [selectedTemplateTarget, setSelectedTemplateTarget] = useState('default');
  const [templateStatusMsg, setTemplateStatusMsg] = useState('');

  // Cache map for all settings templates used in directory loading
  const [allTemplates, setAllTemplates] = useState(() => {
    const saved = localStorage.getItem('tgh_cert_design');
    const defaultDesign = saved ? JSON.parse(saved) : DEFAULT_DESIGN;
    return { default: defaultDesign };
  });

  // Keep active editor design in sync with allTemplates cache reactively
  useEffect(() => {
    if (design) {
      setAllTemplates(prev => ({
        ...prev,
        [selectedTemplateTarget]: design
      }));
    }
  }, [design, selectedTemplateTarget]);

  // ==========================================
  // PARTICIPANTS STATE
  // ==========================================
  const [participants, setParticipants] = useState([]);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  // Filters
  const [searchName, setSearchName] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [filterBatch, setFilterBatch] = useState('');

  // Unique dropdown lists
  const [projectList, setProjectList] = useState([]);
  const [batchList, setBatchList] = useState([]);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [newParticipant, setNewParticipant] = useState({
    participant_name: '',
    project_code: '',
    batch: '',
    facilitator: ''
  });
  const [editingParticipant, setEditingParticipant] = useState(null);

  // Bulk operation status
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkProgress, setBulkProgress] = useState(0);
  const [bulkTotal, setBulkTotal] = useState(0);

  // Dummy participant for Designer preview
  const dummyParticipant = {
    participant_name: 'John Doe / جون دو',
    project_code: 'KU50',
    batch: 'Batch 1 / الدفعة الأولى',
    facilitator: 'Trainer Name / اسم المدرب',
    certificate_id: 'TGH-KU50-0001'
  };

  // Preview elements
  const previewRef = useRef(null);
  const [scale, setScale] = useState(0.6);
  const [previewQr, setPreviewQr] = useState('');

  // Load participants & configurations
  useEffect(() => {
    fetchParticipants();
    fetchDesignSettings('default');
    fetchAllTemplates();
  }, []);

  // Sync settings whenever selected target changes
  useEffect(() => {
    fetchDesignSettings(selectedTemplateTarget);
  }, [selectedTemplateTarget]);

  // Update lists whenever participants change
  useEffect(() => {
    const uniqueProjects = [...new Set(participants.map(p => p.project_code))].filter(Boolean);
    const uniqueBatches = [...new Set(participants.map(p => p.batch))].filter(Boolean);
    setProjectList(uniqueProjects);
    setBatchList(uniqueBatches);
  }, [participants]);

  // Unique active batches for selector dropdown
  const activeBatchesList = React.useMemo(() => {
    const list = [];
    const seen = new Set();
    participants.forEach(p => {
      const proj = String(p.project_code || '').trim();
      const bch = String(p.batch || '').trim();
      const key = `${proj}:${bch}`;
      if (proj && bch && !seen.has(key)) {
        seen.add(key);
        list.push({ project: proj, batch: bch, label: `${proj} - ${bch}` });
      }
    });
    return list.sort((a, b) => a.label.localeCompare(b.label));
  }, [participants]);

  // Adjust preview scale to fit the parent container width
  useEffect(() => {
    function handleResize() {
      if (previewRef.current) {
        const parentWidth = previewRef.current.parentElement.clientWidth;
        const targetWidth = 1123; // Fixed template width in px (A4 landscape)
        const padding = 64; // Account for padding
        const newScale = (parentWidth - padding) / targetWidth;
        setScale(Math.min(newScale, 0.85)); // Cap scale
      }
    }
    window.addEventListener('resize', handleResize);
    handleResize(); // Initial call

    // Generate dummy QR
    QRCode.toDataURL('https://tgh.org/verify?code=TGH-KU50-0001', { width: 150, margin: 1 })
      .then(url => setPreviewQr(url))
      .catch(e => console.error(e));

    return () => window.removeEventListener('resize', handleResize);
  }, [activeTab]);

  // ==========================================
  // API & DATABASE ACTIONS
  // ==========================================
  const fetchDesignSettings = async (targetKey = selectedTemplateTarget) => {
    try {
      const { data, error } = await supabase
        .from('certificate_settings')
        .select('settings')
        .eq('key', targetKey)
        .maybeSingle();

      if (!error && data && data.settings) {
        // Ensure default values exist if keys are missing from older migrations
        const mergedDesign = { ...DEFAULT_DESIGN, ...data.settings };
        setDesign(mergedDesign);
        if (targetKey === 'default') {
          localStorage.setItem('tgh_cert_design', JSON.stringify(mergedDesign));
        }
        setTemplateStatusMsg(targetKey === 'default' ? '' : '✓ Custom design loaded for this batch');
      } else {
        // Fallback to default if a batch is selected but has no settings
        if (targetKey !== 'default') {
          const { data: defaultData } = await supabase
            .from('certificate_settings')
            .select('settings')
            .eq('key', 'default')
            .maybeSingle();

          const defaultSettings = defaultData?.settings || DEFAULT_DESIGN;
          const mergedDesign = { ...DEFAULT_DESIGN, ...defaultSettings };
          setDesign(mergedDesign);
          setTemplateStatusMsg('⚠️ Using Default Template (unsaved for this batch)');
        } else {
          setDesign(DEFAULT_DESIGN);
          setTemplateStatusMsg('');
        }
      }
    } catch (err) {
      console.warn('Unable to load settings, using fallback.', err);
      setDesign(DEFAULT_DESIGN);
    }
  };

  const fetchAllTemplates = async () => {
    try {
      const { data, error } = await supabase
        .from('certificate_settings')
        .select('*');
      if (!error && data) {
        const templatesMap = {};
        data.forEach(row => {
          templatesMap[row.key] = { ...DEFAULT_DESIGN, ...row.settings };
        });
        setAllTemplates(templatesMap);
      }
    } catch (err) {
      console.warn('Failed to load all settings templates:', err);
    }
  };

  const saveDesignSettings = async () => {
    setSaveStatus('Saving...');
    try {
      // Save local first if default
      if (selectedTemplateTarget === 'default') {
        localStorage.setItem('tgh_cert_design', JSON.stringify(design));
      }

      // Attempt to save to Supabase
      const { error } = await supabase
        .from('certificate_settings')
        .upsert({ key: selectedTemplateTarget, settings: design });

      if (error) throw error;
      setSaveStatus('✓ Saved successfully!');
      if (selectedTemplateTarget !== 'default') {
        setTemplateStatusMsg('✓ Saved custom design for this batch');
      }
      await fetchAllTemplates();
    } catch (err) {
      console.error(err);
      setSaveStatus('✓ Saved locally (Server sync failed: ' + err.message + ')');
    }
    setTimeout(() => setSaveStatus(''), 3000);
  };

  const deleteBatchDesignSettings = async () => {
    if (selectedTemplateTarget === 'default') return;
    const batchLabel = selectedTemplateTarget.replace('batch:', '');
    const confirmDelete = window.confirm(`Are you sure you want to delete the custom template design for batch "${batchLabel}"?\nIt will immediately revert to using the Global Default template.`);
    if (!confirmDelete) return;

    setSaveStatus('Deleting batch config...');
    try {
      const { error } = await supabase
        .from('certificate_settings')
        .delete()
        .eq('key', selectedTemplateTarget);

      if (error) throw error;
      setSaveStatus('✓ Custom batch design deleted!');
      await fetchDesignSettings(selectedTemplateTarget);
      await fetchAllTemplates();
    } catch (err) {
      console.error(err);
      alert('Failed to delete custom batch design: ' + err.message);
    }
    setTimeout(() => setSaveStatus(''), 3000);
  };

  const fetchParticipants = async () => {
    setLoadingParticipants(true);
    try {
      const { data, error } = await supabase
        .from('standalone_certificates')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setParticipants(data || []);
    } catch (err) {
      console.error(err);
      alert('Error fetching participants: ' + err.message);
    } finally {
      setLoadingParticipants(false);
    }
  };

  // ==========================================
  // LOGO UPLOAD (UPLOADS TO SUPABASE STORAGE)
  // ==========================================
  const handleLogoUpload = async (e, logoKey) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      alert('File size exceeds 5MB. Please upload a smaller image.');
      return;
    }

    setSaveStatus('Uploading logo...');
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${logoKey}-${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      // Upload to Supabase Storage bucket 'logos'
      const { data, error } = await supabase.storage
        .from('logos')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true
        });

      if (error) {
        throw new Error(
          error.message.includes('row violates') || error.message.includes('bucket')
            ? 'Storage bucket "logos" is not configured or lacks public upload policies. Please run the SQL setup script in your Supabase editor.'
            : error.message
        );
      }

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('logos')
        .getPublicUrl(filePath);

      const publicUrl = publicUrlData.publicUrl;

      setDesign(prev => ({
        ...prev,
        [logoKey]: publicUrl
      }));
      setSaveStatus('✓ Logo uploaded successfully!');
    } catch (err) {
      console.error('Logo upload error:', err);
      alert('Failed to upload logo: ' + err.message);
      setSaveStatus('Upload failed');
    }
    setTimeout(() => setSaveStatus(''), 3000);
  };

  // ==========================================
  // AUTO-ID GENERATION HELPER
  // ==========================================
  const generateNextId = async (projectCode) => {
    const cleanProject = String(projectCode).trim().toUpperCase();

    // Fetch all certificates matching project code to resolve highest sequence locally (robust fallback)
    const { data, error } = await supabase
      .from('standalone_certificates')
      .select('certificate_id')
      .ilike('certificate_id', `TGH-${cleanProject}-%`);

    if (error) {
      console.error('Error finding matching IDs:', error);
    }

    let maxSeq = 0;
    if (data && data.length > 0) {
      data.forEach(item => {
        const parts = item.certificate_id.split('-');
        const lastPart = parts[parts.length - 1];
        const num = parseInt(lastPart, 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      });
    }

    const nextSeq = maxSeq + 1;
    const paddedSeq = String(nextSeq).padStart(4, '0');
    return `TGH-${cleanProject}-${paddedSeq}`;
  };

  // ==========================================
  // ADD & EDIT PARTICIPANT ACTIONS
  // ==========================================
  const handleAddParticipant = async (e) => {
    e.preventDefault();
    const { participant_name, project_code, batch, facilitator } = newParticipant;
    if (!participant_name || !project_code || !batch || !facilitator) {
      alert('Please fill out all fields.');
      return;
    }

    setLoadingParticipants(true);
    try {
      const certId = await generateNextId(project_code);
      const { data, error } = await supabase
        .from('standalone_certificates')
        .insert({
          certificate_id: certId,
          participant_name: participant_name.trim(),
          project_code: project_code.trim().toUpperCase(),
          batch: batch.trim(),
          facilitator: facilitator.trim()
        })
        .select();

      if (error) throw error;

      setIsAddModalOpen(false);
      setNewParticipant({ participant_name: '', project_code: '', batch: '', facilitator: '' });
      await fetchParticipants();
    } catch (err) {
      console.error(err);
      alert('Failed to add participant: ' + err.message);
    } finally {
      setLoadingParticipants(false);
    }
  };

  const handleEditParticipant = async (e) => {
    e.preventDefault();
    if (!editingParticipant.participant_name || !editingParticipant.project_code || !editingParticipant.batch || !editingParticipant.facilitator) {
      alert('Please fill out all fields.');
      return;
    }

    setLoadingParticipants(true);
    try {
      // If project code changed, we should regenerate the Certificate ID to match the project code sequence
      let updatedId = editingParticipant.certificate_id;
      const originalParticipant = participants.find(p => p.id === editingParticipant.id);

      if (originalParticipant.project_code.toUpperCase() !== editingParticipant.project_code.toUpperCase()) {
        const confirmChange = window.confirm(`You changed the Project Code. Do you want to regenerate the Certificate ID (matches sequence of new project code)?`);
        if (confirmChange) {
          updatedId = await generateNextId(editingParticipant.project_code);
        }
      }

      const { error } = await supabase
        .from('standalone_certificates')
        .update({
          certificate_id: updatedId,
          participant_name: editingParticipant.participant_name.trim(),
          project_code: editingParticipant.project_code.trim().toUpperCase(),
          batch: editingParticipant.batch.trim(),
          facilitator: editingParticipant.facilitator.trim()
        })
        .eq('id', editingParticipant.id);

      if (error) throw error;

      setIsEditModalOpen(false);
      setEditingParticipant(null);
      await fetchParticipants();
    } catch (err) {
      console.error(err);
      alert('Failed to save changes: ' + err.message);
    } finally {
      setLoadingParticipants(false);
    }
  };

  const handleDeleteParticipant = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete participant: "${name}"?`)) return;
    setLoadingParticipants(true);
    try {
      const { error } = await supabase
        .from('standalone_certificates')
        .delete()
        .eq('id', id);
      if (error) throw error;
      await fetchParticipants();
      setSelectedIds(prev => prev.filter(selId => selId !== id));
    } catch (err) {
      alert('Failed to delete participant: ' + err.message);
    } finally {
      setLoadingParticipants(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete the ${selectedIds.length} selected participants?`)) return;

    setLoadingParticipants(true);
    try {
      const { error } = await supabase
        .from('standalone_certificates')
        .delete()
        .in('id', selectedIds);
      if (error) throw error;

      setSelectedIds([]);
      await fetchParticipants();
    } catch (err) {
      alert('Failed to delete selected items: ' + err.message);
    } finally {
      setLoadingParticipants(false);
    }
  };

  const handleDeleteAllData = async () => {
    if (participants.length === 0) {
      alert('There is no data to delete.');
      return;
    }

    const confirmDelete = window.confirm(
      '🚨 WARNING: Are you sure you want to delete ALL participant records from the database?\nThis action is permanent and CANNOT be undone!'
    );
    if (!confirmDelete) return;

    const doubleCheck = window.prompt(
      'Type "DELETE ALL" (case-sensitive) to confirm permanent deletion of all data:'
    );
    if (doubleCheck !== 'DELETE ALL') {
      alert('Deletion cancelled. Confirmation text did not match.');
      return;
    }

    setLoadingParticipants(true);
    try {
      const { error } = await supabase
        .from('standalone_certificates')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');

      if (error) throw error;

      setSelectedIds([]);
      await fetchParticipants();
      alert('✓ All participant records have been deleted successfully.');
    } catch (err) {
      console.error(err);
      alert('Failed to delete all data: ' + err.message);
    } finally {
      setLoadingParticipants(false);
    }
  };

  const downloadExcelTemplate = () => {
    const headers = [
      {
        'Participant Name': 'John Doe / جون دو',
        'Project Code': 'KU50',
        'Traininging no/Batch': 'Batch 1 / الدفعة الأولى',
        'Facilitator': 'Trainer Name / اسم المدرب'
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(headers);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Import Template');

    const wscols = [
      { wch: 30 },
      { wch: 15 },
      { wch: 25 },
      { wch: 25 }
    ];
    worksheet['!cols'] = wscols;

    XLSX.writeFile(workbook, 'TGH_Participants_Import_Template.xlsx');
  };

  // ==========================================
  // EXCEL IMPORT PARSING
  // ==========================================
  const handleExcelImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      setLoadingParticipants(true);
      try {
        const ab = event.target.result;
        const wb = XLSX.read(ab, { type: 'array' });
        const firstSheetName = wb.SheetNames[0];
        const worksheet = wb.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet);

        if (jsonData.length === 0) {
          alert('Excel spreadsheet is empty.');
          setLoadingParticipants(false);
          return;
        }

        // Validate and find columns
        // Expected headers: Participant Name, Project Code, Traininging no/Batch (or Batch), Facilitator (or Trainer)
        const rowKeys = Object.keys(jsonData[0]);
        const mappings = {
          nameKey: rowKeys.find(k => /name|participant/i.test(k)),
          projectKey: rowKeys.find(k => /project/i.test(k)),
          batchKey: rowKeys.find(k => /batch|training/i.test(k)),
          facilitatorKey: rowKeys.find(k => /facilitator|trainer/i.test(k))
        };

        if (!mappings.nameKey || !mappings.projectKey || !mappings.batchKey || !mappings.facilitatorKey) {
          alert('Could not auto-detect headers in Excel file.\nRequired Columns:\n1. Participant Name\n2. Project Code\n3. Traininging no/Batch\n4. Facilitator');
          setLoadingParticipants(false);
          return;
        }

        // Keep local sequence cache to avoid duplicated ID generation during batch processing
        const projectSequenceCache = {};

        const parsedCertificates = [];

        for (let i = 0; i < jsonData.length; i++) {
          const row = jsonData[i];
          const nameVal = String(row[mappings.nameKey] || '').trim();
          const projectVal = String(row[mappings.projectKey] || '').trim().toUpperCase();
          const batchVal = String(row[mappings.batchKey] || '').trim();
          const facilitatorVal = String(row[mappings.facilitatorKey] || '').trim();

          if (!nameVal || !projectVal) continue; // Skip incomplete records

          // Determine certificate ID sequence
          if (!projectSequenceCache[projectVal]) {
            // Find current highest ID sequence from db
            const { data } = await supabase
              .from('standalone_certificates')
              .select('certificate_id')
              .ilike('certificate_id', `TGH-${projectVal}-%`);

            let maxSeq = 0;
            if (data && data.length > 0) {
              data.forEach(item => {
                const parts = item.certificate_id.split('-');
                const num = parseInt(parts[parts.length - 1], 10);
                if (!isNaN(num) && num > maxSeq) maxSeq = num;
              });
            }
            projectSequenceCache[projectVal] = maxSeq;
          }

          projectSequenceCache[projectVal] += 1;
          const nextSeq = projectSequenceCache[projectVal];
          const paddedSeq = String(nextSeq).padStart(4, '0');
          const certificateId = `TGH-${projectVal}-${paddedSeq}`;

          parsedCertificates.push({
            certificate_id: certificateId,
            participant_name: nameVal,
            project_code: projectVal,
            batch: batchVal,
            facilitator: facilitatorVal
          });
        }

        if (parsedCertificates.length === 0) {
          alert('No valid participant records found in the Excel sheet.');
          setLoadingParticipants(false);
          return;
        }

        const { error } = await supabase
          .from('standalone_certificates')
          .insert(parsedCertificates);

        if (error) throw error;

        alert(`Successfully imported ${parsedCertificates.length} participants!`);
        await fetchParticipants();
      } catch (err) {
        console.error(err);
        alert('Excel Import failed: ' + err.message);
      } finally {
        setLoadingParticipants(false);
        e.target.value = ''; // Reset file input
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // ==========================================
  // BULK EXPORT LOGIC
  // ==========================================
  const getFilteredParticipants = () => {
    return participants.filter(p => {
      const matchSearch = p.participant_name.toLowerCase().includes(searchName.toLowerCase()) ||
        p.certificate_id.toLowerCase().includes(searchName.toLowerCase());
      const matchProj = filterProject ? p.project_code === filterProject : true;
      const matchBatch = filterBatch ? p.batch === filterBatch : true;
      return matchSearch && matchProj && matchBatch;
    });
  };

  const getSelectedParticipants = () => {
    return participants.filter(p => selectedIds.includes(p.id));
  };

  // Bulk PDF generation helper
  const renderCertificateImages = async (targets) => {
    setBulkTotal(targets.length);
    setBulkProgress(0);

    const images = [];

    // Pre-load web fonts
    await document.fonts.ready;

    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      setBulkStatus(`Rendering: ${p.participant_name || 'Participant'} (${i + 1}/${targets.length})`);

      let container = null;
      try {
        const verifyUrl = `${window.location.origin}/verify?code=${p.certificate_id || ''}`;
        const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 150, margin: 1 });

        const templateKey = `batch:${p.project_code}:${p.batch}`;
        const activeDesign = allTemplates[templateKey] || allTemplates['default'] || DEFAULT_DESIGN;

        // Create an isolated temporary container for this specific participant
        container = document.createElement('div');
        container.style.position = 'absolute';
        container.style.left = '-9999px';
        container.style.top = '-9999px';
        container.innerHTML = buildCertHtmlString(p, activeDesign, qrDataUrl);
        document.body.appendChild(container);

        // Wait for all images inside container to load completely (logos/banners)
        await waitForImages(container);

        // Short delay to ensure font layout and browser paint cycle
        await new Promise(r => setTimeout(r, 150));

        const canvas = await html2canvas(container.firstElementChild, {
          scale: 4, // high res density
          useCORS: true,
          width: 1123,
          height: 794
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        images.push({
          imgData,
          name: p.participant_name || 'Participant',
          code: p.certificate_id || 'ID'
        });
      } catch (err) {
        console.error(`Failed rendering ${p.participant_name || 'unknown'}:`, err);
        images.push({
          error: err.message || String(err),
          name: p.participant_name || 'Participant',
          code: p.certificate_id || 'ID'
        });
      } finally {
        if (container && container.parentNode) {
          container.parentNode.removeChild(container);
        }
      }
      setBulkProgress(i + 1);
    }

    return images;
  };

  const handleBulkExportPdf = async (mode) => {
    const targets = selectedIds.length > 0 ? getSelectedParticipants() : getFilteredParticipants();
    if (targets.length === 0) {
      alert('No participants selected or matching current filters.');
      return;
    }

    const modeLabel = mode === 'zip' ? 'ZIP Archive' : (mode === 'combined' ? 'Combined PDF' : 'Individual Downloads');
    const confirmMsg = `Generate certificates for ${targets.length} participants using "${modeLabel}"?`;
    if (!window.confirm(confirmMsg)) return;

    setBulkStatus('Initializing render engine...');
    try {
      const rendered = await renderCertificateImages(targets);

      const successfulRenders = rendered.filter(r => !r.error);
      const failedRenders = rendered.filter(r => r.error);

      if (successfulRenders.length === 0) {
        const errorDetails = failedRenders.map(r => `- ${r.name} (${r.code}): ${r.error}`).join('\n');
        alert(`All certificate renders failed.\n\nDetails:\n${errorDetails}`);
        setBulkStatus('');
        return;
      }

      setBulkStatus('Compiling outputs...');

      if (mode === 'individual') {
        for (let i = 0; i < successfulRenders.length; i++) {
          const item = successfulRenders[i];
          const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
          pdf.addImage(item.imgData, 'JPEG', 0, 0, 297, 210);
          const safeName = (item.name || 'Participant').replace(/\s+/g, '_');
          pdf.save(`Certificate_${safeName}_${item.code || 'ID'}.pdf`);
          await new Promise(r => setTimeout(r, 300)); // stagger downloads to prevent browser blocking
        }
      } else if (mode === 'combined') {
        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        for (let i = 0; i < successfulRenders.length; i++) {
          if (i > 0) pdf.addPage();
          pdf.addImage(successfulRenders[i].imgData, 'JPEG', 0, 0, 297, 210);
        }
        const projName = targets[0]?.project_code || 'TGH';
        pdf.save(`Certificates_${projName}_Combined.pdf`);
      } else if (mode === 'zip') {
        const JSZipConstructor = JSZip.default || JSZip;
        const zip = new JSZipConstructor();

        for (let i = 0; i < successfulRenders.length; i++) {
          const item = successfulRenders[i];
          const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
          pdf.addImage(item.imgData, 'JPEG', 0, 0, 297, 210);
          const pdfBlob = pdf.output('blob');

          // Strip illegal OS filename characters: \ / : * ? " < > |
          const safeName = (item.name || 'Participant').replace(/[\/\\:\*\?"<>\|]/g, '');
          const cleanName = `${safeName.replace(/\s+/g, '_')}_${item.code || 'ID'}.pdf`;
          zip.file(cleanName, pdfBlob);
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const zipLink = document.createElement('a');
        zipLink.href = URL.createObjectURL(zipBlob);
        zipLink.download = `Certificates_${targets[0]?.project_code || 'TGH'}_Export.zip`;
        zipLink.click();
      }

      let completionMsg = `✓ Generation completed successfully! (Processed: ${successfulRenders.length})`;
      if (failedRenders.length > 0) {
        completionMsg += `\n⚠️ Warning: ${failedRenders.length} renders failed.`;
      }
      setBulkStatus(completionMsg);
      if (failedRenders.length > 0) {
        const errorDetails = failedRenders.map(r => `- ${r.name} (${r.code}): ${r.error}`).join('\n');
        alert(`Export completed with errors.\n\nFailed renders:\n${errorDetails}`);
      }
    } catch (err) {
      console.error(err);
      alert('Error during bulk download compiling: ' + err.message);
      setBulkStatus('');
    } finally {
      setTimeout(() => setBulkStatus(''), 4000);
    }
  };

  const handleSelectRow = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(selId => selId !== id) : [...prev, id]
    );
  };

  const handleSelectAll = (checked, filteredList) => {
    if (checked) {
      const allIds = filteredList.map(p => p.id);
      setSelectedIds(allIds);
    } else {
      setSelectedIds([]);
    }
  };

  // Filter lists
  const filteredList = getFilteredParticipants();

  return (
    <div className="app-container">
      <header className="header">
        <div className="brand">
          <img src="/logo.png" alt="TGH Logo" style={{ height: '36px', width: 'auto', objectFit: 'contain' }} />
          <div>
            <h1 className="brand-title">TGH Certificate Generator</h1>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <nav className="tabs-nav">
            <button
              className={`tab-btn ${activeTab === 'designer' ? 'active' : ''}`}
              onClick={() => setActiveTab('designer')}
            >
              🎨 Designer
            </button>
            <button
              className={`tab-btn ${activeTab === 'participants' ? 'active' : ''}`}
              onClick={() => setActiveTab('participants')}
            >
              👥 Participants ({participants.length})
            </button>
          </nav>

          <button
            className="btn btn-secondary"
            onClick={handleSignOut}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: 'var(--text-muted)',
              transition: 'var(--transition-fast)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#ef4444';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.4)';
              e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.05)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--text-muted)';
              e.currentTarget.style.borderColor = 'var(--border-color)';
              e.currentTarget.style.backgroundColor = 'var(--bg-card)';
            }}
          >
            🚪 Sign Out
          </button>
        </div>
      </header>

      <main className="main-content">
        {activeTab === 'designer' ? (
          <div className="designer-grid">

            {/* Designer Configuration Sidebar */}
            <div className="designer-sidebar">
              <div className="sidebar-scroll">

                {/* Editing Target Config */}
                <div className="form-group" style={{ marginBottom: '20px', paddingBottom: '16px', borderBottom: '1px solid var(--border-color)' }}>
                  <label style={{ fontWeight: '700', color: 'var(--primary)' }}>Target Configuration</label>
                  <select
                    value={selectedTemplateTarget}
                    onChange={(e) => setSelectedTemplateTarget(e.target.value)}
                    className="form-select"
                    style={{ border: '1px solid var(--primary)', backgroundColor: 'rgba(212, 175, 55, 0.05)' }}
                  >
                    <option value="default">🌐 Global Default Template</option>
                    {activeBatchesList.map(b => (
                      <option key={`${b.project}:${b.batch}`} value={`batch:${b.project}:${b.batch}`}>
                        📦 Batch: {b.label}
                      </option>
                    ))}
                  </select>
                  {templateStatusMsg && (
                    <div style={{
                      marginTop: '8px',
                      fontSize: '0.8rem',
                      padding: '6px 10px',
                      borderRadius: '4px',
                      backgroundColor: selectedTemplateTarget === 'default' ? 'transparent' : (templateStatusMsg.includes('⚠️') ? 'rgba(234, 179, 8, 0.1)' : 'rgba(34, 197, 94, 0.1)'),
                      color: selectedTemplateTarget === 'default' ? 'var(--text-muted)' : (templateStatusMsg.includes('⚠️') ? '#eab308' : '#22c55e'),
                      border: selectedTemplateTarget === 'default' ? 'none' : (templateStatusMsg.includes('⚠️') ? '1px solid rgba(234, 179, 8, 0.2)' : '1px solid rgba(34, 197, 94, 0.2)'),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}>
                      <span>{templateStatusMsg}</span>
                      {selectedTemplateTarget !== 'default' && !templateStatusMsg.includes('⚠️') && (
                        <button
                          type="button"
                          onClick={deleteBatchDesignSettings}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: '700',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'rgba(239, 68, 68, 0.1)'
                          }}
                        >
                          🗑️ Revert
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <h3 className="section-title">Logos (Left & Middle)</h3>

                <div className="logo-row" style={{ marginBottom: '12px' }}>
                  <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label>Donor Logo (Left)</label>
                    <label className="file-upload-btn">
                      📁 Upload PNG
                      <input
                        type="file"
                        accept="image/png, image/jpeg"
                        onChange={(e) => handleLogoUpload(e, 'leftLogo')}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {design.leftLogo && (
                      <div className="logo-preview-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '6px', border: '1px solid var(--border-color, #e2e8f0)', borderRadius: '6px', backgroundColor: 'rgba(255,255,255,0.05)', marginTop: '4px' }}>
                        <img src={design.leftLogo} alt="Left Logo Preview" style={{ height: '32px', maxWidth: '60px', objectFit: 'contain', borderRadius: '4px' }} />
                        <button
                          type="button"
                          onClick={() => setDesign(prev => ({ ...prev, leftLogo: '' }))}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            padding: '4px 8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          ❌ Clear
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label>Partner Logo (Middle)</label>
                    <label className="file-upload-btn">
                      📁 Upload PNG
                      <input
                        type="file"
                        accept="image/png, image/jpeg"
                        onChange={(e) => handleLogoUpload(e, 'partnerLogo')}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {design.partnerLogo && (
                      <div className="logo-preview-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '6px', border: '1px solid var(--border-color, #e2e8f0)', borderRadius: '6px', backgroundColor: 'rgba(255,255,255,0.05)', marginTop: '4px' }}>
                        <img src={design.partnerLogo} alt="Partner Logo Preview" style={{ height: '32px', maxWidth: '60px', objectFit: 'contain', borderRadius: '4px' }} />
                        <button
                          type="button"
                          onClick={() => setDesign(prev => ({ ...prev, partnerLogo: '' }))}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            padding: '4px 8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          ❌ Clear
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {design.partnerLogo && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', marginBottom: '16px' }}>
                    <input
                      type="checkbox"
                      id="showPartnerLogoCheckbox"
                      checked={design.showPartnerLogo !== false}
                      onChange={(e) => setDesign(prev => ({ ...prev, showPartnerLogo: e.target.checked }))}
                      style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                    />
                    <label htmlFor="showPartnerLogoCheckbox" style={{ fontSize: '0.9rem', cursor: 'pointer', userSelect: 'none', color: 'var(--text-main)' }}>
                      Show Partner Logo on Certificate
                    </label>
                  </div>
                )}

                <h3 className="section-title">Language & Layout</h3>

                <div className="form-group">
                  <label>Language Settings</label>
                  <select
                    value={design.language}
                    onChange={(e) => setDesign(prev => ({ ...prev, language: e.target.value }))}
                    className="form-select"
                  >
                    <option value="bilingual">Bilingual (English + Arabic)</option>
                    <option value="en">English Only</option>
                    <option value="ar">Arabic Only (Full Right-to-Left)</option>
                  </select>
                </div>

                <h3 className="section-title">Typography & Styling</h3>

                <div className="form-group">
                  <label>English / Latin Font</label>
                  <select
                    value={design.fontFamilyEn || 'Playfair Display'}
                    onChange={(e) => setDesign(prev => ({ ...prev, fontFamilyEn: e.target.value }))}
                    className="form-select"
                  >
                    <option value="Playfair Display">Playfair Display (Serif)</option>
                    <option value="Libre Franklin">Libre Franklin (Sans-Serif)</option>
                    <option value="Bodoni Moda">Bodoni Moda (Elegant Serif)</option>
                    <option value="EB Garamond">EB Garamond (Classic Serif)</option>
                    <option value="Inter">Inter (Modern Sans)</option>
                    <option value="Roboto">Roboto (Universal Sans)</option>
                    <option value="Montserrat">Montserrat (Geometric Sans)</option>
                    <option value="Lora">Lora (Literary Serif)</option>
                    <option value="Cinzel">Cinzel (Roman Serif)</option>
                    <option value="Outfit">Outfit (Sleek Geometric)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Arabic Font</label>
                  <select
                    value={design.fontFamilyAr || 'Cairo'}
                    onChange={(e) => setDesign(prev => ({ ...prev, fontFamilyAr: e.target.value }))}
                    className="form-select"
                  >
                    <option value="Cairo">Cairo (Modern Sans - Default)</option>
                    <option value="Amiri">Amiri (Classical Naskh)</option>
                    <option value="Tajawal">Tajawal (Neutral Sans)</option>
                    <option value="Almarai">Almarai (Corporate Sans)</option>
                    <option value="Reem Kufi">Reem Kufi (Decorative Kufic)</option>
                    <option value="El Messiri">El Messiri (Stylized Display)</option>
                    <option value="Changa">Changa (Heavy Headline)</option>
                    <option value="Lemonada">Lemonada (Rounded display)</option>
                    <option value="Scheherazade New">Scheherazade New (Traditional Naskh)</option>
                    <option value="Kufam">Kufam (Modern Kufic)</option>
                    <option value="Noto Sans Arabic">Noto Sans Arabic (Universal Sans)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Participant Name Font</label>
                  <select
                    value={design.fontFamilyName || 'Bodoni Moda'}
                    onChange={(e) => setDesign(prev => ({ ...prev, fontFamilyName: e.target.value }))}
                    className="form-select"
                  >
                    <option value="Bodoni Moda">Bodoni Moda (Elegant Serif)</option>
                    <option value="Playfair Display">Playfair Display (Serif)</option>
                    <option value="EB Garamond">EB Garamond (Classic Serif)</option>
                    <option value="Great Vibes">Great Vibes (Elegant Script/Calligraphy)</option>
                    <option value="Pinyon Script">Pinyon Script (Ultra-Elegant Script)</option>
                    {/* Arabic Fonts */}
                    <option value="Amiri">Amiri (Classical Naskh - Arabic)</option>
                    <option value="Cairo">Cairo (Modern Sans - Arabic)</option>
                    <option value="Tajawal">Tajawal (Neutral Sans - Arabic)</option>
                    <option value="Almarai">Almarai (Corporate Sans - Arabic)</option>
                    <option value="Reem Kufi">Reem Kufi (Decorative Kufic - Arabic)</option>
                    <option value="El Messiri">El Messiri (Stylized Display - Arabic)</option>
                    <option value="Changa">Changa (Heavy Headline - Arabic)</option>
                    <option value="Lemonada">Lemonada (Rounded Cursive - Arabic)</option>
                    <option value="Scheherazade New">Scheherazade New (Traditional Naskh - Arabic)</option>
                    <option value="Kufam">Kufam (Modern Kufic - Arabic)</option>
                    <option value="Noto Sans Arabic">Noto Sans Arabic (Universal Sans - Arabic)</option>
                  </select>
                </div>

                {/* Font Sizes Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                  <div className="form-group">
                    <label>Title Size (px)</label>
                    <input
                      type="number"
                      min="20"
                      max="72"
                      value={design.fontSizeTitle || 38}
                      onChange={(e) => setDesign(prev => ({ ...prev, fontSizeTitle: Number(e.target.value) }))}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label>Subtitle Size (px)</label>
                    <input
                      type="number"
                      min="10"
                      max="32"
                      value={design.fontSizeSubtitle || 16}
                      onChange={(e) => setDesign(prev => ({ ...prev, fontSizeSubtitle: Number(e.target.value) }))}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label>Name Size (px)</label>
                    <input
                      type="number"
                      min="24"
                      max="80"
                      value={design.fontSizeName || 42}
                      onChange={(e) => setDesign(prev => ({ ...prev, fontSizeName: Number(e.target.value) }))}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label>Body Text Size (px)</label>
                    <input
                      type="number"
                      min="10"
                      max="24"
                      value={design.fontSizeBody || 13.5}
                      onChange={(e) => setDesign(prev => ({ ...prev, fontSizeBody: Number(e.target.value) }))}
                      className="form-input"
                      step="0.5"
                    />
                  </div>
                </div>

                {/* Colors Picker Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                  <div className="form-group">
                    <label>Title Color</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="color"
                        value={design.colorTitle || '#000000'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorTitle: e.target.value }))}
                        style={{ width: '28px', height: '28px', border: 'none', borderRadius: '4px', cursor: 'pointer', padding: '0', background: 'none' }}
                      />
                      <input
                        type="text"
                        value={design.colorTitle || '#000000'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorTitle: e.target.value }))}
                        className="form-input"
                        style={{ fontSize: '0.75rem', padding: '4px 6px' }}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Subtitle Color</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="color"
                        value={design.colorSubtitle || '#1c1b1b'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorSubtitle: e.target.value }))}
                        style={{ width: '28px', height: '28px', border: 'none', borderRadius: '4px', cursor: 'pointer', padding: '0', background: 'none' }}
                      />
                      <input
                        type="text"
                        value={design.colorSubtitle || '#1c1b1b'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorSubtitle: e.target.value }))}
                        className="form-input"
                        style={{ fontSize: '0.75rem', padding: '4px 6px' }}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Name Color</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="color"
                        value={design.colorName || '#E69B17'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorName: e.target.value }))}
                        style={{ width: '28px', height: '28px', border: 'none', borderRadius: '4px', cursor: 'pointer', padding: '0', background: 'none' }}
                      />
                      <input
                        type="text"
                        value={design.colorName || '#E69B17'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorName: e.target.value }))}
                        className="form-input"
                        style={{ fontSize: '0.75rem', padding: '4px 6px' }}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Body Color</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="color"
                        value={design.colorBody || '#1c1b1b'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorBody: e.target.value }))}
                        style={{ width: '28px', height: '28px', border: 'none', borderRadius: '4px', cursor: 'pointer', padding: '0', background: 'none' }}
                      />
                      <input
                        type="text"
                        value={design.colorBody || '#1c1b1b'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorBody: e.target.value }))}
                        className="form-input"
                        style={{ fontSize: '0.75rem', padding: '4px 6px' }}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Signatures Color</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="color"
                        value={design.colorSignatures || '#000000'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorSignatures: e.target.value }))}
                        style={{ width: '28px', height: '28px', border: 'none', borderRadius: '4px', cursor: 'pointer', padding: '0', background: 'none' }}
                      />
                      <input
                        type="text"
                        value={design.colorSignatures || '#000000'}
                        onChange={(e) => setDesign(prev => ({ ...prev, colorSignatures: e.target.value }))}
                        className="form-input"
                        style={{ fontSize: '0.75rem', padding: '4px 6px' }}
                      />
                    </div>
                  </div>
                </div>

                <h3 className="section-title">English Text Templates</h3>

                <div className="form-group">
                  <label>Certificate Title</label>
                  <input
                    type="text"
                    value={design.titleEn}
                    onChange={(e) => setDesign(prev => ({ ...prev, titleEn: e.target.value }))}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label>Subtitle / Intro</label>
                  <input
                    type="text"
                    value={design.subtitleEn}
                    onChange={(e) => setDesign(prev => ({ ...prev, subtitleEn: e.target.value }))}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label>Body Text Paragraph</label>
                  <textarea
                    rows="3"
                    value={design.bodyEn}
                    onChange={(e) => setDesign(prev => ({ ...prev, bodyEn: e.target.value }))}
                    className="form-textarea"
                    placeholder="Placeholders: {name}, {project}, {batch}, {facilitator}, {id}"
                  />
                </div>

                <div className="form-group">
                  <label>Trainer Label</label>
                  <input
                    type="text"
                    value={design.trainerLabelEn}
                    onChange={(e) => setDesign(prev => ({ ...prev, trainerLabelEn: e.target.value }))}
                    className="form-input"
                  />
                </div>

                <h3 className="section-title">Arabic Text Templates</h3>

                <div className="form-group">
                  <label>Certificate Title (Ar)</label>
                  <input
                    type="text"
                    value={design.titleAr}
                    onChange={(e) => setDesign(prev => ({ ...prev, titleAr: e.target.value }))}
                    className="form-input arabic-font"
                  />
                </div>

                <div className="form-group">
                  <label>Subtitle / Intro (Ar)</label>
                  <input
                    type="text"
                    value={design.subtitleAr}
                    onChange={(e) => setDesign(prev => ({ ...prev, subtitleAr: e.target.value }))}
                    className="form-input arabic-font"
                  />
                </div>

                <div className="form-group">
                  <label>Body Text Paragraph (Ar)</label>
                  <textarea
                    rows="3"
                    value={design.bodyAr}
                    onChange={(e) => setDesign(prev => ({ ...prev, bodyAr: e.target.value }))}
                    className="form-textarea arabic-font"
                    placeholder="موقع الحقول: {name}, {project}, {batch}, {facilitator}, {id}"
                  />
                </div>

                <div className="form-group">
                  <label>Trainer Label (Ar)</label>
                  <input
                    type="text"
                    value={design.trainerLabelAr}
                    onChange={(e) => setDesign(prev => ({ ...prev, trainerLabelAr: e.target.value }))}
                    className="form-input arabic-font"
                  />
                </div>

                <h3 className="section-title">Signatures & Authorities</h3>

                <div className="form-group">
                  <label>Trainer Default Name</label>
                  <input
                    type="text"
                    value={design.trainerName || ''}
                    onChange={(e) => setDesign(prev => ({ ...prev, trainerName: e.target.value }))}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label>Project Manager Name</label>
                  <input
                    type="text"
                    value={design.pmName || ''}
                    onChange={(e) => setDesign(prev => ({ ...prev, pmName: e.target.value }))}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label>Project Manager Title</label>
                  <input
                    type="text"
                    value={design.pmTitle || ''}
                    onChange={(e) => setDesign(prev => ({ ...prev, pmTitle: e.target.value }))}
                    className="form-input"
                  />
                </div>

              </div>

              {/* Sidebar Action Footer */}
              <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-base)' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--primary)', fontWeight: '600' }}>{saveStatus}</span>
                <button className="btn btn-primary" onClick={saveDesignSettings}>
                  💾 Save Configuration
                </button>
              </div>
            </div>

            {/* Certificate Preview Right Panel */}
            <div className="preview-container" ref={previewRef}>
              <div className="preview-toolbar">
                <span className="preview-title">Live Layout Canvas Preview (1123 x 794)</span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn btn-secondary" onClick={() => {
                    const confirmClear = window.confirm('Reset template settings and logos back to default?');
                    if (confirmClear) {
                      setDesign(DEFAULT_DESIGN);
                      localStorage.setItem('tgh_cert_design', JSON.stringify(DEFAULT_DESIGN));
                    }
                  }}>
                    🔄 Reset Layout
                  </button>
                  <button className="btn btn-primary" onClick={() => downloadSingleCertificatePdf(dummyParticipant, design)}>
                    📥 Download Test PDF
                  </button>
                </div>
              </div>

              {/* Scaled Preview Box */}
              <div style={{ transform: `scale(${scale})`, transformOrigin: 'center center', margin: '20px 0', transition: 'transform 0.15s ease' }}>
                <div
                  className="aspect-ratio-box"
                  style={{ width: '1123px', height: '794px', maxWidth: 'none' }}
                  dangerouslySetInnerHTML={{ __html: buildCertHtmlString(dummyParticipant, design, previewQr) }}
                />
              </div>

              <div style={{ position: 'absolute', bottom: '16px', left: '16px', right: '16px', display: 'flex', justifyContent: 'center', gap: '24px', pointerEvents: 'none' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Aspect Proportions: 1123px × 794px (A4 Landscape)
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Auto-Zoom: {Math.round(scale * 100)}%
                </span>
              </div>
            </div>

          </div>
        ) : (
          /* ==========================================
             PARTICIPANTS DIRECTORY TAB
             ========================================== */
          <div className="directory-card">

            {/* Filters and search bar */}
            <div className="toolbar-row">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="🔍 Search name or Certificate ID..."
                  value={searchName}
                  onChange={(e) => setSearchName(e.target.value)}
                  className="form-input"
                  style={{ flex: 1 }}
                />

                <select
                  value={filterProject}
                  onChange={(e) => setFilterProject(e.target.value)}
                  className="form-select"
                  style={{ width: '150px' }}
                >
                  <option value="">All Projects</option>
                  {projectList.map(p => <option key={p} value={p}>{p}</option>)}
                </select>

                <select
                  value={filterBatch}
                  onChange={(e) => setFilterBatch(e.target.value)}
                  className="form-select"
                  style={{ width: '150px' }}
                >
                  <option value="">All Batches</option>
                  {batchList.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>

              <div className="action-buttons">
                {selectedIds.length > 0 && (
                  <button className="btn btn-danger" onClick={handleDeleteSelected}>
                    🗑️ Delete Selected ({selectedIds.length})
                  </button>
                )}

                {participants.length > 0 && (
                  <button className="btn btn-danger" onClick={handleDeleteAllData}>
                    🚨 Delete All Data
                  </button>
                )}

                <button className="btn btn-secondary" onClick={downloadExcelTemplate}>
                  📄 Download Template
                </button>

                <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                  📥 Import Excel
                  <input
                    type="file"
                    accept=".xlsx, .xls"
                    onChange={handleExcelImport}
                    style={{ display: 'none' }}
                  />
                </label>

                <button className="btn btn-primary" onClick={() => setIsAddModalOpen(true)}>
                  ➕ Add Participant
                </button>
              </div>
            </div>

            {/* Bulk status bar */}
            {bulkStatus && (
              <div style={{ background: 'var(--bg-base)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '16px 20px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '6px' }}>
                  <span style={{ fontWeight: '600', color: 'var(--primary)' }}>{bulkStatus}</span>
                  <span style={{ color: 'var(--text-muted)' }}>{bulkProgress} / {bulkTotal}</span>
                </div>
                {bulkTotal > 0 && (
                  <div className="progress-bar-container">
                    <div className="progress-bar-fill" style={{ width: `${(bulkProgress / bulkTotal) * 100}%` }}></div>
                  </div>
                )}
              </div>
            )}

            {/* Participants list table */}
            <div className="table-container">
              {loadingParticipants ? (
                <div style={{ padding: '60px 0', textSelfAlign: 'center' }}>
                  <div className="loading-spinner"></div>
                  <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading secure database...</p>
                </div>
              ) : filteredList.length === 0 ? (
                <div style={{ padding: '80px 0', textSelfAlign: 'center', textAlign: 'center' }}>
                  <div style={{ fontSize: '3rem', marginBottom: '12px' }}>👥</div>
                  <h3 style={{ fontSize: '1.2rem', marginBottom: '4px' }}>No Participants Found</h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Add participants manually or upload an Excel spreadsheet.
                  </p>
                </div>
              ) : (
                <table className="premium-table">
                  <thead>
                    <tr>
                      <th style={{ width: '40px', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={filteredList.length > 0 && selectedIds.length === filteredList.length}
                          onChange={(e) => handleSelectAll(e.target.checked, filteredList)}
                          style={{ cursor: 'pointer' }}
                        />
                      </th>
                      <th>Certificate ID</th>
                      <th>Participant Name</th>
                      <th>Project Code</th>
                      <th>Training / Batch</th>
                      <th>Facilitator</th>
                      <th style={{ width: '220px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredList.map(p => {
                      const isSelected = selectedIds.includes(p.id);
                      return (
                        <tr key={p.id} style={{ backgroundColor: isSelected ? 'rgba(212, 175, 55, 0.03)' : 'transparent' }}>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleSelectRow(p.id)}
                              style={{ cursor: 'pointer' }}
                            />
                          </td>
                          <td className="participant-id">{p.certificate_id}</td>
                          <td style={{ fontWeight: '600' }}>{p.participant_name}</td>
                          <td>
                            <span style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: '500' }}>
                              {p.project_code}
                            </span>
                          </td>
                          <td>{p.batch}</td>
                          <td style={{ color: 'var(--text-muted)' }}>{p.facilitator}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                              <button className="btn btn-secondary" onClick={() => {
                                const templateKey = `batch:${p.project_code}:${p.batch}`;
                                const activeDesign = allTemplates[templateKey] || allTemplates['default'] || DEFAULT_DESIGN;
                                downloadSingleCertificatePdf(p, activeDesign);
                              }} style={{ padding: '6px 10px', fontSize: '0.75rem' }}>
                                📥 PDF
                              </button>
                              <button className="btn btn-secondary" onClick={() => {
                                setEditingParticipant(p);
                                setIsEditModalOpen(true);
                              }} style={{ padding: '6px 10px', fontSize: '0.75rem' }}>
                                ✏️ Edit
                              </button>
                              <button className="btn btn-danger" onClick={() => handleDeleteParticipant(p.id, p.participant_name)} style={{ padding: '6px 10px', fontSize: '0.75rem' }}>
                                🗑️ Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Table bottom summary and bulk downloads */}
            {!loadingParticipants && filteredList.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Showing {filteredList.length} of {participants.length} total participants
                  {selectedIds.length > 0 && ` (${selectedIds.length} selected)`}
                </span>

                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginRight: '6px' }}>
                    Bulk Download {selectedIds.length > 0 ? 'Selected' : 'Filtered'}:
                  </span>
                  <button className="btn btn-secondary" onClick={() => handleBulkExportPdf('individual')} style={{ fontSize: '0.8rem', padding: '8px 12px' }}>
                    Individual PDFs
                  </button>
                  <button className="btn btn-secondary" onClick={() => handleBulkExportPdf('combined')} style={{ fontSize: '0.8rem', padding: '8px 12px' }}>
                    Combined PDF
                  </button>
                  <button className="btn btn-primary" onClick={() => handleBulkExportPdf('zip')} style={{ fontSize: '0.8rem', padding: '8px 12px' }}>
                    📦 ZIP Archive
                  </button>
                </div>
              </div>
            )}

          </div>
        )}
      </main>

      {/* ==========================================
         ADD PARTICIPANT MODAL
         ========================================== */}
      {isAddModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ animation: 'scaleUp 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
            <div className="modal-header">
              <h3 className="modal-title">➕ Add New Participant</h3>
              <button className="modal-close" onClick={() => setIsAddModalOpen(false)}>×</button>
            </div>

            <form onSubmit={handleAddParticipant}>
              <div className="form-group">
                <label>Participant Name</label>
                <input
                  type="text"
                  value={newParticipant.participant_name}
                  onChange={(e) => setNewParticipant(prev => ({ ...prev, participant_name: e.target.value }))}
                  placeholder="e.g. John Doe / جون دو"
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label>Project Code</label>
                <input
                  type="text"
                  value={newParticipant.project_code}
                  onChange={(e) => setNewParticipant(prev => ({ ...prev, project_code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. KU50"
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label>Training no / Batch</label>
                <input
                  type="text"
                  value={newParticipant.batch}
                  onChange={(e) => setNewParticipant(prev => ({ ...prev, batch: e.target.value }))}
                  placeholder="e.g. Batch 1 / الدفعة الأولى"
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label>Facilitator Name</label>
                <input
                  type="text"
                  value={newParticipant.facilitator}
                  onChange={(e) => setNewParticipant(prev => ({ ...prev, facilitator: e.target.value }))}
                  placeholder="e.g. Mr. Ahmed"
                  className="form-input"
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '28px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsAddModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Participant
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==========================================
         EDIT PARTICIPANT MODAL
         ========================================== */}
      {isEditModalOpen && editingParticipant && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ animation: 'scaleUp 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
            <div className="modal-header">
              <h3 className="modal-title">✏️ Edit Participant</h3>
              <button className="modal-close" onClick={() => {
                setIsEditModalOpen(false);
                setEditingParticipant(null);
              }}>×</button>
            </div>

            <form onSubmit={handleEditParticipant}>
              <div className="form-group">
                <label>Certificate ID (Read-only)</label>
                <input
                  type="text"
                  value={editingParticipant.certificate_id}
                  className="form-input"
                  style={{ opacity: 0.6, fontFamily: 'monospace', fontWeight: '700' }}
                  disabled
                />
              </div>

              <div className="form-group">
                <label>Participant Name</label>
                <input
                  type="text"
                  value={editingParticipant.participant_name}
                  onChange={(e) => setEditingParticipant(prev => ({ ...prev, participant_name: e.target.value }))}
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label>Project Code</label>
                <input
                  type="text"
                  value={editingParticipant.project_code}
                  onChange={(e) => setEditingParticipant(prev => ({ ...prev, project_code: e.target.value.toUpperCase() }))}
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label>Training no / Batch</label>
                <input
                  type="text"
                  value={editingParticipant.batch}
                  onChange={(e) => setEditingParticipant(prev => ({ ...prev, batch: e.target.value }))}
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label>Facilitator Name</label>
                <input
                  type="text"
                  value={editingParticipant.facilitator}
                  onChange={(e) => setEditingParticipant(prev => ({ ...prev, facilitator: e.target.value }))}
                  className="form-input"
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '28px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => {
                  setIsEditModalOpen(false);
                  setEditingParticipant(null);
                }}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminDashboard;
