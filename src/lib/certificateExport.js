import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

export const DEFAULT_DESIGN = {
  leftLogo: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDQOxlNXq43Dvo7VjmQ289bG_f6-2RmZpV1wDUiJ0hnx9FItUiqK4kY1n1iIIJ7dvprJ7efxYLLWh3hHbkP_UXOo16ZFZb6G83mG0fFF4ntGQsp9SZ6hMkoQ4HQ646P_u1woLhRd5WDx5wDFPeS6_Cmm4SD9xtuqhLxR4qR1-RTmUnaIfNr4R0nwZH4wbu1q5OiH6UJqfapMTE_vf8-H3zyWDodgtTaXg3DwnTDCVkpu4fZAheI-k8Fmmqkz8FSeFD6v5uCBTjom5Q', // Default donor/FIFA logo
  partnerLogo: '', // Partner Logo URL/Base64
  showPartnerLogo: true, // Show/Hide Partner Logo
  rightLogo: '/logo.png?v=3', // Official TGH Logo
  
  // English Defaults
  titleEn: 'Certificate of Participation',
  subtitleEn: 'This is to certify that',
  bodyEn: 'has participated in the \'{project}\' training organized by the Triangle Génération Humanitaire (TGH) and funded by FIFA Foundation Community Programme. The training included essential skills such as problem-solving, time management, building self-confidence, conflict resolution, and effective communication skills.',
  pmName: 'Hardi Fadhil',
  pmTitle: 'Project Manager',
  trainerLabelEn: 'Trainer',
  trainerName: 'Trainer Name',
  
  // Arabic Defaults
  titleAr: 'شهادة مشاركة',
  subtitleAr: 'نشهد أن',
  bodyAr: 'قد شارك في تدريب \'{project}\' الذي نظمته منظمة Triangle Génération Humanitaire (TGH) والممول من برنامج مجتمع مؤسسة FIFA. واشتمل التدريب على المهارات الأساسية مثل حل المشكلات، وإدارة الوقت، وبناء الثقة بالنفس، وحل النزاعات، ومهارات الاتصال الفعال.',
  pmTitleAr: 'مدير المشروع',
  trainerLabelAr: 'المدرب',
  
  language: 'en',

  // Font Families
  fontFamilyEn: 'Playfair Display',
  fontFamilyAr: 'Cairo',
  fontFamilyName: 'Bodoni Moda',

  // Font Sizes
  fontSizeTitle: 38,
  fontSizeSubtitle: 16,
  fontSizeName: 42,
  fontSizeBody: 13.5,

  // Text Colors
  colorTitle: '#000000',
  colorSubtitle: '#1c1b1b',
  colorName: '#E69B17',
  colorBody: '#1c1b1b',
  colorSignatures: '#000000'
};

/**
 * Builds the HTML layout string for rendering inside the container.
 * Styled exactly per your design instructions:
 * - A4 Landscape proportions (1123px * 794px)
 * - Base background: Dark green to black radial gradient
 * - Left edge: Narrow vertical light-gray strip (width: 15px)
 * - White chevron/polygon pointing right, covering most width and housing content
 * - Parallel orange/gold diagonal stripes on the right
 * - Black triangular area in the bottom-right corner
 */
export function buildCertHtmlString(participant, design, qrDataUrl) {
  const isEn = design.language === 'en';
  const isAr = design.language === 'ar';

  // Replace placeholders in body text
  const replacePlaceholders = (text) => {
    if (!text) return '';
    return text
      .replace(/{name}/g, participant.participant_name || '')
      .replace(/{project}/g, participant.project_code || '')
      .replace(/{batch}/g, participant.batch || '')
      .replace(/{facilitator}/g, participant.facilitator || '')
      .replace(/{id}/g, participant.certificate_id || '');
  };

  const bodyTextEn = replacePlaceholders(design.bodyEn || DEFAULT_DESIGN.bodyEn);
  const bodyTextAr = replacePlaceholders(design.bodyAr || DEFAULT_DESIGN.bodyAr);

  // Resolve name font family to prevent English-only fallback failures with Arabic characters
  const nameFont = isAr && (!design.fontFamilyName || ['Playfair Display', 'Libre Franklin', 'Bodoni Moda', 'EB Garamond', 'Inter', 'Roboto', 'Montserrat', 'Lora', 'Cinzel', 'Outfit', 'Great Vibes', 'Pinyon Script'].includes(design.fontFamilyName))
    ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr)
    : (design.fontFamilyName || DEFAULT_DESIGN.fontFamilyName);

  return `
    <div class="certificate-wrapper" style="
      position: relative;
      width: 1123px;
      height: 794px;
      background-color: #ffffff;
      overflow: hidden;
      box-sizing: border-box;
      color: #1c1b1b;
    ">
      
      <!-- 1. Narrow vertical light-gray strip along the left edge -->
      <div style="
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 15px;
        background-color: #d1d5db;
        z-index: 15;
      "></div>

      <!-- 2. PowerPoint Slide Background Banner Image (image2.png / tgh_banner.png) -->
      <!-- Rotated 180 degrees and placed on the right, matching Slide 1 layout exactly -->
      <div style="
        position: absolute;
        right: 0;
        top: 0;
        bottom: 0;
        width: 243px;
        height: 794px;
        z-index: 2;
        overflow: hidden;
      ">
        <img src="/tgh_banner.png?v=3" style="
          width: 100%;
          height: 100%;
          object-fit: fill;
          transform: rotate(180deg);
        " />
      </div>

      <!-- 3. Content Section (positioned on top of white canvas area) -->
      <div style="
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 1123px;
        z-index: 10;
        box-sizing: border-box;
      ">
        
        <!-- ==========================================
             CONTENT SECTION
             ========================================== -->
        <div style="
          width: 780px; /* Constrained to avoid angled chevron boundaries */
          height: 100%;
          padding: 130px 40px 60px 80px;
          display: flex;
          flex-direction: column;
          position: relative;
          box-sizing: border-box;
        ">
          <!-- Top Logos Row -->
          <div style="
            position: absolute;
            top: 45px;
            left: 80px;
            width: 760px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            z-index: 30;
            box-sizing: border-box;
          ">
            <!-- Donor Logo -->
            <div style="width: 120px; height: 70px; display: flex; align-items: center; justify-content: flex-start;">
              ${design.leftLogo ? `<img src="${design.leftLogo}" style="max-height: 100%; max-width: 100%; object-fit: contain;" />` : ''}
            </div>

            <!-- Partner/Middle Logo -->
            <div style="width: 120px; height: 70px; display: flex; align-items: center; justify-content: center;">
              ${design.partnerLogo && design.showPartnerLogo !== false ? `<img src="${design.partnerLogo}" style="max-height: 100%; max-width: 100%; object-fit: contain;" />` : ''}
            </div>

            <!-- TGH Brand Logo -->
            <div style="width: 150px; height: 70px; display: flex; align-items: center; justify-content: flex-end;">
              <img src="${design.rightLogo || '/logo.png?v=3'}" style="max-height: 100%; max-width: 100%; object-fit: contain;" />
            </div>
          </div>

          <!-- Centered text details -->
          <div style="display: flex; flex-direction: column; justify-content: center; align-items: center; flex: 1; margin-bottom: 80px;">
            <!-- Title -->
            <h1 dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="
              font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; 
              font-style: italic; 
              font-size: ${design.fontSizeTitle || DEFAULT_DESIGN.fontSizeTitle}px; 
              font-weight: 700; 
              color: ${design.colorTitle || DEFAULT_DESIGN.colorTitle}; 
              text-align: center; 
              margin: 0 0 12px 0; 
              text-transform: uppercase; 
              letter-spacing: ${isAr ? 'normal' : '0.05em'};
              white-space: nowrap;
            ">
              ${isAr ? (design.titleAr || DEFAULT_DESIGN.titleAr) : (design.titleEn || DEFAULT_DESIGN.titleEn)}
            </h1>

            <!-- Subtitle -->
            <h2 dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="
              font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; 
              font-size: ${design.fontSizeSubtitle || DEFAULT_DESIGN.fontSizeSubtitle}px; 
              font-weight: 700; 
              color: ${design.colorSubtitle || DEFAULT_DESIGN.colorSubtitle}; 
              text-align: center; 
              margin: 0 0 24px 0;
              letter-spacing: ${isAr ? 'normal' : '0.1em'};
              text-transform: uppercase;
            ">
              ${isAr ? (design.subtitleAr || DEFAULT_DESIGN.subtitleAr) : (design.subtitleEn || DEFAULT_DESIGN.subtitleEn)}
            </h2>

            <!-- Name line -->
            <div style="
              width: 85%; 
              border-bottom: 1px dashed #c1c8c0; 
              padding-bottom: 4px; 
              margin-bottom: 24px; 
              display: flex; 
              justify-content: center; 
              position: relative;
            ">
              <div dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="
                font-family: '${nameFont}', serif; 
                font-style: italic; 
                font-size: ${design.fontSizeName || DEFAULT_DESIGN.fontSizeName}px; 
                color: ${design.colorName || DEFAULT_DESIGN.colorName}; 
                text-align: center;
                line-height: 1.1;
                letter-spacing: normal;
              ">
                ${participant.participant_name}
              </div>
            </div>

            <!-- Body text -->
            <div style="width: 90%; margin: 0 auto;">
              <p dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="
                font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; 
                font-size: ${design.fontSizeBody || DEFAULT_DESIGN.fontSizeBody}px; 
                font-weight: 700; 
                color: ${design.colorBody || DEFAULT_DESIGN.colorBody}; 
                line-height: 1.7; 
                text-align: justify;
                text-justify: inter-word;
                letter-spacing: ${isAr ? 'normal' : '0.02em'};
                margin: 0;
                direction: ${isAr ? 'rtl' : 'ltr'};
              ">
                ${isAr ? bodyTextAr : bodyTextEn}
              </p>
            </div>
          </div>

          <!-- Bottom Signatures Row -->
          <div style="
            position: absolute;
            bottom: 60px;
            left: 80px; 
            width: 660px; 
            display: flex; 
            justify-content: space-between; 
            align-items: flex-end; 
            box-sizing: border-box;
          ">
            <!-- Trainer -->
            <div style="display: flex; flex-direction: column; align-items: center; width: 190px;">
              <div style="width: 100%; height: 1px; background-color: ${design.colorSignatures || DEFAULT_DESIGN.colorSignatures}; margin-bottom: 6px;"></div>
              <span dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; font-size: 14px; font-weight: 700; color: ${design.colorSignatures || DEFAULT_DESIGN.colorSignatures}; text-align: center; letter-spacing: normal;">
                ${participant.facilitator || design.trainerName || ''}
              </span>
              <span dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; font-style: italic; font-size: 14px; color: ${design.colorSubtitle || DEFAULT_DESIGN.colorSubtitle}; margin-top: 2px; text-align: center; letter-spacing: normal;">
                ${isAr ? (design.trainerLabelAr || DEFAULT_DESIGN.trainerLabelAr) : (design.trainerLabelEn || DEFAULT_DESIGN.trainerLabelEn)}
              </span>
            </div>

            <!-- Project Manager -->
            <div style="display: flex; flex-direction: column; align-items: center; width: 190px;">
              <div style="width: 100%; height: 1px; background-color: ${design.colorSignatures || DEFAULT_DESIGN.colorSignatures}; margin-bottom: 6px;"></div>
              <span dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; font-size: 14px; font-weight: 700; color: ${design.colorSignatures || DEFAULT_DESIGN.colorSignatures}; text-align: center; letter-spacing: normal;">
                ${design.pmName || ''}
              </span>
              <span dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}" style="font-family: '${isAr ? (design.fontFamilyAr || DEFAULT_DESIGN.fontFamilyAr) : (design.fontFamilyEn || DEFAULT_DESIGN.fontFamilyEn)}', sans-serif; font-style: italic; font-size: 14px; color: ${design.colorSubtitle || DEFAULT_DESIGN.colorSubtitle}; margin-top: 2px; text-align: center; letter-spacing: normal;">
                ${design.pmTitle || ''}
              </span>
            </div>
          </div>

        </div>

      </div>

      <!-- 5. QR Code block sitting over the bottom right triangle -->
      <div style="
        position: absolute;
        bottom: 40px;
        right: 40px;
        z-index: 20;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      ">
        <div style="
          width: 88px;
          height: 88px;
          background-color: #E79A2A;
          padding: 6px;
          display: flex;
          align-items: center;
          justify-content: center;
          box-sizing: border-box;
        ">
          ${qrDataUrl ? `<img src="${qrDataUrl}" style="width: 100%; height: 100%; object-fit: contain;" />` : ''}
        </div>
        <span style="
          font-family: 'Libre Franklin', sans-serif;
          font-size: 9px;
          font-weight: 600;
          color: #ffffff;
          text-shadow: 0 1px 2px rgba(0,0,0,0.8);
          text-transform: uppercase;
          letter-spacing: 1.5px;
          margin-top: 8px;
        ">
          Verify Credential
        </span>
        <span style="
          font-family: monospace;
          font-size: 8px;
          font-weight: 700;
          color: #ffffff;
          text-shadow: 0 1px 2px rgba(0,0,0,0.8);
          margin-top: 2px;
        ">
          ID: ${participant.certificate_id}
        </span>
      </div>

    </div>
  `;
}

/**
 * Renders a participant's certificate as a PDF file and triggers the download.
 */
export async function downloadSingleCertificatePdf(participant, design) {
  const verifyUrl = `${window.location.origin}/verify?code=${participant.certificate_id}`;
  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 150, margin: 1 });
  } catch (err) {
    console.error('Failed to generate QR Code:', err);
  }

  // Create temporary offscreen container
  const container = document.createElement('div');
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.top = '-9999px';
  container.innerHTML = buildCertHtmlString(participant, design, qrDataUrl);
  document.body.appendChild(container);

  // Load necessary Google Fonts dynamically
  if (!document.getElementById('pptx-fonts-link')) {
    const link = document.createElement('link');
    link.id = 'pptx-fonts-link';
    link.href = 'https://fonts.googleapis.com/css2?family=Almarai:wght@300;400;700;800&family=Amiri:ital,wght@0,400;0,700;1,400;1,700&family=Cairo:wght@200..1000&family=Changa:wght@200..800&family=Cinzel:wght@400..900&family=EB+Garamond:ital,wght@0,400..800;1,400..800&family=El+Messiri:wght@400..700&family=Great+Vibes&family=Inter:wght@100..900&family=Kufam:ital,wght@0,400..900;1,400..900&family=Lemonada:wght@300..700&family=Libre+Franklin:ital,wght@0,100..900;1,100..900&family=Lora:ital,wght@0,400..700;1,400..700&family=Montserrat:ital,wght@0,100..900;1,100..900&family=Noto+Sans+Arabic:wght@100..900&family=Outfit:wght@100..900&family=Pinyon+Script&family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Reem+Kufi:wght@400..700&family=Roboto:ital,wght@0,100..900;1,100..900&family=Scheherazade+New:wght@400;700&family=Tajawal:wght@200..900&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }

  // Allow fonts to load and render
  await document.fonts.ready;
  
  // Wait for all images to load fully
  await waitForImages(container);
  await new Promise(r => setTimeout(r, 200));

  try {
    const canvas = await html2canvas(container.firstElementChild, {
      scale: 4, // high res density
      useCORS: true,
      width: 1123,
      height: 794
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    pdf.addImage(imgData, 'JPEG', 0, 0, 297, 210);
    const safeName = (participant.participant_name || 'Participant').replace(/\s+/g, '_');
    pdf.save(`Certificate_${safeName}_${participant.certificate_id || 'ID'}.pdf`);
  } catch (err) {
    console.error('Error generating PDF:', err);
    alert('Failed to generate certificate PDF: ' + err.message);
  } finally {
    document.body.removeChild(container);
  }
}

/**
 * Checks all <img> elements in the container and waits for them to load.
 */
export function waitForImages(element) {
  const imgs = Array.from(element.querySelectorAll('img'));
  const promises = imgs.map(img => {
    if (img.complete) return Promise.resolve();
    return new Promise(resolve => {
      img.onload = resolve;
      img.onerror = resolve;
    });
  });
  return Promise.all(promises);
}
