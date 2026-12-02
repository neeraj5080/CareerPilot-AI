import { jsPDF } from 'jspdf';
import type { Battlecard, CandidateProfile, ResumeVersion } from '../types/career.ts';

function addWrappedText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const lines = doc.splitTextToSize(text, maxWidth) as string[];
  let cursorY = y;
  for (const line of lines) {
    if (cursorY > 275) {
      doc.addPage();
      cursorY = 18;
    }
    doc.text(line, x, cursorY);
    cursorY += lineHeight;
  }
  return cursorY;
}

function addSectionHeader(doc: jsPDF, title: string, y: number): number {
  let cursorY = y;
  if (cursorY > 265) {
    doc.addPage();
    cursorY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(title.toUpperCase(), 16, cursorY);
  cursorY += 2;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(16, cursorY, 194, cursorY);
  return cursorY + 5;
}

export function exportResumeToPdf(resume: ResumeVersion, profile: CandidateProfile | null) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 18;

  // Candidate Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(profile?.fullName || 'Candidate Resume', 16, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const contactParts = [
    profile?.email,
    profile?.phone,
    profile?.location,
    profile?.githubUrl,
    profile?.linkedinUrl,
  ].filter(Boolean);
  if (contactParts.length > 0) {
    y = addWrappedText(doc, contactParts.join('  |  '), 16, y, 178, 4.5);
  }
  y += 2;

  // Target Role line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 64, 175);
  doc.text(
    `${resume.targetRole}${resume.companyName ? ` — Tailored for ${resume.companyName}` : ''} (v${resume.versionNumber})`,
    16,
    y
  );
  y += 7;

  // Summary
  if (resume.tailoredSummary) {
    y = addSectionHeader(doc, 'Professional Summary', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    y = addWrappedText(doc, resume.tailoredSummary, 16, y, 178, 4.5);
    y += 4;
  }

  // Education
  if (profile?.education && profile.education.length > 0) {
    y = addSectionHeader(doc, 'Education', y);
    for (const edu of profile.education) {
      if (y > 270) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(`${edu.institution}`, 16, y);
      doc.setFont('helvetica', 'normal');
      doc.text(edu.graduationYear || '', 194, y, { align: 'right' });
      y += 4.5;
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      const degLine = `${edu.degree}${edu.branch ? ` in ${edu.branch}` : ''}${edu.gpa ? ` — GPA: ${edu.gpa}` : ''}`;
      y = addWrappedText(doc, degLine, 16, y, 178, 4.5);
      y += 2;
    }
    y += 2;
  }

  // Skills
  if (resume.skillsHighlighted.length > 0) {
    y = addSectionHeader(doc, 'Technical Skills', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    y = addWrappedText(doc, resume.skillsHighlighted.join('  •  '), 16, y, 178, 4.5);
    y += 4;
  }

  // Experience
  if (resume.selectedExperiences.length > 0) {
    y = addSectionHeader(doc, 'Experience', y);
    for (const exp of resume.selectedExperiences) {
      if (y > 265) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(`${exp.title} — ${exp.organization}`, 16, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text(exp.duration || '', 194, y, { align: 'right' });
      y += 5;

      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const b of exp.bullets || []) {
        y = addWrappedText(doc, `• ${b}`, 18, y, 175, 4.3);
      }
      y += 3;
    }
  }

  // Projects
  if (resume.selectedProjects.length > 0) {
    y = addSectionHeader(doc, 'Relevant Projects', y);
    for (const proj of resume.selectedProjects) {
      if (y > 265) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(proj.name, 16, y);
      y += 4.5;
      if (proj.technologies?.length) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.8);
        doc.setTextColor(71, 85, 105);
        y = addWrappedText(doc, `Stack: ${proj.technologies.join(', ')}`, 16, y, 178, 4);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const b of proj.bullets || []) {
        y = addWrappedText(doc, `• ${b}`, 18, y, 175, 4.3);
      }
      y += 3;
    }
  }

  // Certifications & Achievements
  if ((profile?.certifications?.length ?? 0) > 0 || (profile?.achievements?.length ?? 0) > 0) {
    y = addSectionHeader(doc, 'Certifications & Achievements', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    for (const cert of profile?.certifications || []) {
      y = addWrappedText(doc, `• ${cert.name} (${cert.issuer}${cert.year ? `, ${cert.year}` : ''})`, 16, y, 178, 4.3);
    }
    for (const ach of profile?.achievements || []) {
      y = addWrappedText(doc, `• ${ach}`, 16, y, 178, 4.3);
    }
  }

  const safeSlug = `${resume.companyName || 'NextRole'}_${resume.targetRole}_v${resume.versionNumber}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 60);
  doc.save(`${safeSlug}.pdf`);
}

export function exportBattlecardToPdf(card: Battlecard) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 18;

  // Title banner
  doc.setFillColor(15, 23, 42);
  doc.rect(14, 12, 182, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(`${card.companyName} — Interview Battlecard`, 18, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(191, 219, 254);
  doc.text(`Target Role: ${card.jobTitle}`, 18, 28);
  y = 42;

  y = addSectionHeader(doc, 'Company Snapshot', y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  y = addWrappedText(doc, card.companyOverview, 16, y, 178, 4.5);
  y += 4;

  y = addSectionHeader(doc, 'Skills Alignment', y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Role Requirements:', 16, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  y = addWrappedText(doc, card.requiredSkills.join(' • ') || 'None specified', 16, y, 178, 4.3);
  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.text('Your Demonstrated / Matching Skills:', 16, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  y = addWrappedText(doc, card.matchingSkills.join(' • ') || 'Review job requirements', 16, y, 178, 4.3);
  y += 4;

  if (card.relevantProjects.length > 0) {
    y = addSectionHeader(doc, 'Project Talking Points', y);
    doc.setFontSize(9.5);
    for (const p of card.relevantProjects) {
      doc.setFont('helvetica', 'bold');
      doc.text(`• ${p.name}`, 16, y);
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      y = addWrappedText(doc, p.talkingPoint, 20, y, 173, 4.3);
      y += 2;
    }
    y += 2;
  }

  if (card.technicalTopics.length > 0) {
    y = addSectionHeader(doc, 'Key Technical Topics to Review', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const topic of card.technicalTopics) {
      y = addWrappedText(doc, `• ${topic}`, 16, y, 178, 4.3);
    }
    y += 3;
  }

  if (card.likelyQuestions.length > 0) {
    y = addSectionHeader(doc, 'Likely Interview Questions', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const q of card.likelyQuestions) {
      y = addWrappedText(doc, `• ${q}`, 16, y, 178, 4.3);
    }
    y += 3;
  }

  if (card.hrPrep.length > 0 || card.companyPrep.length > 0) {
    y = addSectionHeader(doc, 'HR & Company Preparation Notes', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const item of [...card.hrPrep, ...card.companyPrep]) {
      y = addWrappedText(doc, `• ${item}`, 16, y, 178, 4.3);
    }
    y += 3;
  }

  if (card.questionsToAsk.length > 0) {
    y = addSectionHeader(doc, 'Questions to Ask the Interviewer', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const q of card.questionsToAsk) {
      y = addWrappedText(doc, `• ${q}`, 16, y, 178, 4.3);
    }
    y += 3;
  }

  if (card.checklist.length > 0) {
    y = addSectionHeader(doc, 'Interview-Day Checklist', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const c of card.checklist) {
      y = addWrappedText(doc, `${c.completed ? '[x]' : '[ ]'} ${c.item}`, 16, y, 178, 4.3);
    }
  }

  const safeSlug = `${card.companyName}_${card.jobTitle}_Battlecard`.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
  doc.save(`${safeSlug}.pdf`);
}
