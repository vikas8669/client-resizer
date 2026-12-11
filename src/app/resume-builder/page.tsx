"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";

import {
  ResumeForm,
  ResumeSectionTab,
} from "@/features/resume/components/ResumeForm";
import { ResumePreview } from "@/features/resume/components/ResumePreview";
import {
  INITIAL_RESUME_DATA,
  IResumeData,
  ResumeTemplateId,
  ResumeSectionKey,
  DEFAULT_SECTION_ORDER,
  SECTION_METADATA,
} from "@/features/resume/types";
import apiClient from "@/api/api";
import { ENDPOINTS } from "@/api/endpoints";
import { useResumePayment } from "@/features/resume/hooks/useResumePayment";
import { ResumePaymentModal } from "@/features/resume/components/ResumePaymentModal";
import { ResumeAuthModal } from "@/features/resume/components/ResumeAuthModal";
import { getStoredUser } from "@/lib/auth";
import { RESUME_TEMPLATES, getTemplateMeta } from "@/features/resume/templates";

import {
  Download,
  RotateCcw,
  Sparkles,
  Zap,
  FileText,
  FileCode,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Printer,
  ChevronDown,
  Layers,
  Check,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Loader2,
  CloudOff,
  Palette,
  X,
} from "lucide-react";

export default function ResumeBuilderPage() {
  const [resumeData, setResumeData] = useState<IResumeData>(INITIAL_RESUME_DATA);
  const [activeTab, setActiveTab] = useState<ResumeSectionTab>("header");
  const [previewFormat, setPreviewFormat] = useState<"html" | "pdf" | "tex">("pdf");
  const [zoomLevel, setZoomLevel] = useState<number>(86);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isTemplateMenuOpen, setIsTemplateMenuOpen] = useState(false);
  const [isSectionsMenuOpen, setIsSectionsMenuOpen] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error" | "conflict">("saved");
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [paperHeight, setPaperHeight] = useState<number>(1123);
  const [failedDownloadId, setFailedDownloadId] = useState<string | null>(null);

  const lastSavedDataRef = useRef<string>("");
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const userZoomedRef = useRef<boolean>(false);
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const paperMeasureRef = useRef<HTMLDivElement>(null);

  const {
    credits,
    activePackId,
    isLoggedIn,
    isAdmin,
    isFreeAdmin,
    plans,
    isPaying,
    isPaymentModalOpen,
    setIsPaymentModalOpen,
    isAuthModalOpen,
    setIsAuthModalOpen,
    purchasePack,
    requestDownloadWithCredit,
  } = useResumePayment(resumeData._id);

  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Auto-fit preview zoom to available viewport width unless user manually zoomed
  useEffect(() => {
    const viewport = previewViewportRef.current;
    if (!viewport) return;

    const updateFitZoom = () => {
      if (userZoomedRef.current) return;
      const width = viewport.clientWidth;
      if (!width) return;
      const padding = width < 640 ? 24 : 64;
      const available = Math.max(width - padding, 260);
      const fit = Math.min(86, Math.max(35, Math.floor((available / 794) * 100)));
      setZoomLevel(fit);
    };

    updateFitZoom();
    const observer = new ResizeObserver(updateFitZoom);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [mobileView, previewFormat]);

  // Track rendered paper height so scaled container has exact layout bounds
  useEffect(() => {
    const el = paperMeasureRef.current;
    if (!el) return;

    const updateHeight = () => {
      if (el.offsetHeight) {
        setPaperHeight(el.offsetHeight);
      }
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [resumeData, previewFormat, mobileView]);

  // Restore draft: check URL params for ID, then backend for user's draft, then localStorage
  useEffect(() => {
    let isMounted = true;
    async function loadResume() {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const resumeIdParam = searchParams.get("id");

        if (resumeIdParam) {
          try {
            const res = await apiClient.get(`${ENDPOINTS.RESUMES}/${resumeIdParam}`);
            if (res.data?.data && isMounted) {
              setResumeData(res.data.data);
              lastSavedDataRef.current = JSON.stringify(res.data.data);
              setSaveStatus("saved");
              return;
            }
          } catch (e) {
            console.warn("Could not load resume by ID from backend", e);
          }
        }

        // Check if logged-in user has saved resumes on backend
        const user = getStoredUser();
        if (user) {
          try {
            const listRes = await apiClient.get(ENDPOINTS.RESUMES);
            if (listRes.data?.data && listRes.data.data.length > 0 && isMounted) {
              const latest = listRes.data.data[0];
              setResumeData(latest);
              lastSavedDataRef.current = JSON.stringify(latest);
              setSaveStatus("saved");
              return;
            }
          } catch (listErr) {
            // fallback to local draft
          }
        }

        // Fallback to local draft
        const savedDraft = localStorage.getItem("printpix_resume_draft");
        if (savedDraft && isMounted) {
          const parsed = JSON.parse(savedDraft);
          if (parsed && typeof parsed === "object" && parsed.personalInfo) {
            setResumeData(parsed);
            lastSavedDataRef.current = JSON.stringify(parsed);
            setSaveStatus("saved");
          }
        }
      } catch (e) {
        console.error("Failed to restore resume draft", e);
      }
    }

    loadResume();
    return () => {
      isMounted = false;
    };
  }, []);

  // Debounced backend autosave with optimistic concurrency check
  useEffect(() => {
    const currentStr = JSON.stringify(resumeData);

    // Save to local storage immediately as offline buffer
    try {
      localStorage.setItem("printpix_resume_draft", currentStr);
    } catch (e) {
      // ignore
    }

    if (!lastSavedDataRef.current) {
      lastSavedDataRef.current = currentStr;
      return;
    }

    if (currentStr === lastSavedDataRef.current) {
      return;
    }

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    setSaveStatus("saving");

    saveTimeoutRef.current = setTimeout(async () => {
      const user = getStoredUser();
      if (!user) {
        setSaveStatus("saved");
        return;
      }

      try {
        const isNew = !resumeData._id || resumeData._id.startsWith("draft_");
        if (isNew) {
          const res = await apiClient.post(ENDPOINTS.RESUMES, {
            title: resumeData.title || `${resumeData.personalInfo.name || "My"}'s Resume`,
            headerTitle: resumeData.headerTitle,
            jobTitle: resumeData.jobTitle,
            templateId: resumeData.templateId,
            templateVersion: resumeData.templateVersion || "1.0.0",
            personalInfo: resumeData.personalInfo,
            visibility: resumeData.visibility,
            sectionOrder: resumeData.sectionOrder,
            objective: resumeData.objective,
            skills: resumeData.skills,
            skillGroups: resumeData.skillGroups,
            experience: resumeData.experience,
            projects: resumeData.projects,
            education: resumeData.education,
            certifications: resumeData.certifications,
            achievements: resumeData.achievements,
            volunteer: resumeData.volunteer,
            customSections: resumeData.customSections,
          });

          if (res.data?.data?._id) {
            setResumeData((prev) => ({
              ...prev,
              _id: res.data.data._id,
              revision: res.data.data.revision || 1,
            }));
            lastSavedDataRef.current = JSON.stringify({
              ...resumeData,
              _id: res.data.data._id,
              revision: res.data.data.revision || 1,
            });
          }
        } else {
          const res = await apiClient.put(`${ENDPOINTS.RESUMES}/${resumeData._id}`, {
            title: resumeData.title,
            headerTitle: resumeData.headerTitle,
            jobTitle: resumeData.jobTitle,
            templateId: resumeData.templateId,
            templateVersion: resumeData.templateVersion || "1.0.0",
            personalInfo: resumeData.personalInfo,
            visibility: resumeData.visibility,
            sectionOrder: resumeData.sectionOrder,
            objective: resumeData.objective,
            skills: resumeData.skills,
            skillGroups: resumeData.skillGroups,
            experience: resumeData.experience,
            projects: resumeData.projects,
            education: resumeData.education,
            certifications: resumeData.certifications,
            achievements: resumeData.achievements,
            volunteer: resumeData.volunteer,
            customSections: resumeData.customSections,
            clientRevision: resumeData.revision,
          });

          if (res.data?.data?.revision) {
            setResumeData((prev) => ({
              ...prev,
              revision: res.data.data.revision,
            }));
            lastSavedDataRef.current = JSON.stringify({
              ...resumeData,
              revision: res.data.data.revision,
            });
          }
        }
        setSaveStatus("saved");
      } catch (err: any) {
        if (err?.response?.status === 409) {
          setSaveStatus("conflict");
          toast.warning("Newer revision exists on server. Refresh or continue editing to sync.");
        } else {
          setSaveStatus("error");
        }
      }
    }, 1500);

    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [resumeData]);

  // Reset to default sample data
  const handleReset = () => {
    if (confirm("Reset resume to sample data? Any unsaved edits will be replaced.")) {
      setResumeData(INITIAL_RESUME_DATA);
      localStorage.removeItem("printpix_resume_draft");
      toast.success("Resume reset to sample data!");
    }
  };

  // Change template
  const handleTemplateSelect = (templateId: ResumeTemplateId) => {
    setResumeData((prev) => ({ ...prev, templateId }));
    setIsTemplateMenuOpen(false);
    toast.success(`Template changed to ${templateId.replace("_", " ").toUpperCase()}`);
  };

  // Reorder sections
  const handleMoveSection = (secKey: ResumeSectionKey, direction: "up" | "down") => {
    const currentOrder =
      resumeData.sectionOrder && resumeData.sectionOrder.length > 0
        ? resumeData.sectionOrder
        : DEFAULT_SECTION_ORDER;
    const idx = currentOrder.indexOf(secKey);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentOrder.length) return;

    const newOrder = [...currentOrder];
    const [moved] = newOrder.splice(idx, 1);
    newOrder.splice(targetIdx, 0, moved);

    setResumeData({
      ...resumeData,
      sectionOrder: newOrder,
    });
  };

  // Toggle section visibility
  const handleToggleVisibility = (secKey: ResumeSectionKey) => {
    const meta = SECTION_METADATA[secKey];
    if (!meta) return;
    const visKey = meta.visibilityKey;
    const current = resumeData.visibility[visKey] !== false;
    setResumeData({
      ...resumeData,
      visibility: {
        ...resumeData.visibility,
        [visKey]: !current,
      },
    });
    toast.success(`${meta.label} ${!current ? "visible" : "hidden"}`);
  };

  // 100% Client-Side PDF Generation + 24h Server Recovery Cache
  const handleDownloadPdf = async (downloadId?: string) => {
    const paperElem = document.getElementById("resume-paper");
    const fileName = `${(resumeData.personalInfo.name || "Resume").replace(/\s+/g, "_")}.pdf`;

    if (!paperElem) {
      if (downloadId) {
        try {
          setIsDownloading(true);
          const fallbackRes = await apiClient.get(ENDPOINTS.RESUME_DOWNLOAD_FILE(downloadId), {
            responseType: "blob",
          });
          const url = URL.createObjectURL(new Blob([fallbackRes.data], { type: "application/pdf" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
          toast.success("PDF recovered and downloaded!");
          return;
        } catch (fallbackErr: any) {
          await apiClient
            .post(ENDPOINTS.RESUME_DOWNLOAD_FAIL(downloadId), {
              message: fallbackErr?.message || "Preview element unavailable",
            })
            .catch(() => {});
        } finally {
          setIsDownloading(false);
        }
      }
      toast.error("Resume preview element not found. Switch to PDF view or retry from Purchase History.");
      return;
    }

    let sandbox: HTMLDivElement | null = null;
    try {
      setIsDownloading(true);
      toast.info("Generating high-resolution PDF...");

      // Create an isolated offscreen sandbox container at exact A4 desktop width (794px = 210mm at 96dpi)
      // This completely isolates the resume from parent split-pane flex/grid bounds and zoom scale transforms.
      sandbox = document.createElement("div");
      sandbox.style.position = "fixed";
      sandbox.style.left = "-9999px";
      sandbox.style.top = "0";
      sandbox.style.width = "794px";
      sandbox.style.minWidth = "794px";
      sandbox.style.maxWidth = "794px";
      sandbox.style.backgroundColor = "#ffffff";
      sandbox.style.zIndex = "-9999";
      sandbox.style.margin = "0";
      sandbox.style.padding = "0";

      const clone = paperElem.cloneNode(true) as HTMLElement;
      clone.style.width = "794px";
      clone.style.minWidth = "794px";
      clone.style.maxWidth = "794px";
      clone.style.transform = "none";
      clone.style.margin = "0";
      clone.style.boxShadow = "none";
      clone.style.setProperty("-webkit-font-smoothing", "antialiased");
      clone.style.setProperty("text-rendering", "geometricPrecision");

      sandbox.appendChild(clone);
      document.body.appendChild(sandbox);

      // Brief wait to ensure clone styles and fonts are applied
      await new Promise((resolve) => setTimeout(resolve, 80));

      // Extract all interactive links (GitHub, LinkedIn, projects, email) with their exact bounds
      const cloneRect = clone.getBoundingClientRect();
      const pxToMm = 210 / (clone.offsetWidth || 794);
      const linkElements = Array.from(clone.querySelectorAll("a"));
      const linksData = linkElements
        .map((a) => {
          const rawHref = a.getAttribute("href") || "";
          if (!rawHref || rawHref === "#") return null;

          let url = rawHref.trim();
          if (
            !url.startsWith("http://") &&
            !url.startsWith("https://") &&
            !url.startsWith("mailto:") &&
            !url.startsWith("tel:")
          ) {
            url = `https://${url}`;
          }

          const r = a.getBoundingClientRect();
          return {
            url,
            x: (r.left - cloneRect.left) * pxToMm,
            y: (r.top - cloneRect.top) * pxToMm,
            w: r.width * pxToMm,
            h: r.height * pxToMm,
          };
        })
        .filter(Boolean) as Array<{ url: string; x: number; y: number; w: number; h: number }>;

      // Function to sanitize modern color functions (lab(), oklch(), color()) unsupported by html2canvas
      const sanitizeColors = (root: HTMLElement | Document) => {
        const allEls = root.querySelectorAll("*");
        allEls.forEach((el) => {
          const htmlEl = el as HTMLElement;
          if (!htmlEl.style) return;
          try {
            const computed = window.getComputedStyle(htmlEl);
            if (computed.color && (computed.color.includes("lab(") || computed.color.includes("oklch("))) {
              htmlEl.style.color = "#18181b";
            }
            if (
              computed.backgroundColor &&
              (computed.backgroundColor.includes("lab(") || computed.backgroundColor.includes("oklch("))
            ) {
              htmlEl.style.backgroundColor = "#ffffff";
            }
            if (
              computed.borderColor &&
              (computed.borderColor.includes("lab(") || computed.borderColor.includes("oklch("))
            ) {
              htmlEl.style.borderColor = "#e4e4e7";
            }
          } catch {
            // ignore
          }
        });
      };

      sanitizeColors(clone);

      // High-resolution 2.8x (~300 DPI) canvas capture with zero font blur
      const canvas = await html2canvas(clone, {
        scale: 2.8,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        width: 794,
        windowWidth: 1200,
        imageTimeout: 0,
        onclone: (clonedDoc) => {
          sanitizeColors(clonedDoc);
        },
      });

      // Lossless PNG data URL (prevents lossy JPEG dullness & compression artifacts around text)
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      const pdfWidth = 210;
      const pdfHeight = 297;
      const imgWidth = pdfWidth;
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;

      // Single-page tolerance (if within 6mm over, fit in 1 page cleanly)
      if (imgHeight <= pdfHeight + 6) {
        pdf.addImage(imgData, "PNG", 0, 0, imgWidth, Math.min(imgHeight, pdfHeight), undefined, "FAST");

        // Add clickable PDF link annotations to Page 1
        linksData.forEach(({ url, x, y, w, h }) => {
          if (w > 0 && h > 0 && y < pdfHeight) {
            pdf.link(x, y, w, h, { url });
          }
        });
      } else {
        // Multi-page slicing
        let heightLeft = imgHeight;
        let position = 0;
        let totalPages = 1;

        pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight, undefined, "FAST");
        heightLeft -= pdfHeight;

        while (heightLeft > 0) {
          position = position - pdfHeight;
          pdf.addPage();
          totalPages++;
          pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight, undefined, "FAST");
          heightLeft -= pdfHeight;
        }

        // Add clickable PDF link annotations mapped to each page
        linksData.forEach(({ url, x, y, w, h }) => {
          if (w <= 0 || h <= 0) return;
          const pageIndex = Math.floor(y / pdfHeight);
          const pageNum = pageIndex + 1;
          if (pageNum <= totalPages) {
            const yInPage = y - pageIndex * pdfHeight;
            pdf.setPage(pageNum);
            pdf.link(x, yInPage, w, h, { url });
          }
        });
      }

      const fileName = `${(resumeData.personalInfo.name || "Resume").replace(/\s+/g, "_")}.pdf`;
      pdf.save(fileName);
      setFailedDownloadId(null);
      toast.success("PDF downloaded successfully!");

      // Cache generated PDF temporarily on backend for 24h recovery & Purchase History
      if (downloadId) {
        try {
          const pdfDataUri = pdf.output("datauristring");
          await apiClient.post(
            ENDPOINTS.RESUME_DOWNLOAD_PDF_CACHE(downloadId),
            { pdfBase64: pdfDataUri },
            { timeout: 10000 }
          );
        } catch (cacheErr) {
          console.warn("Could not cache temporary PDF:", cacheErr);
        }
      }
    } catch (err: any) {
      console.error("PDF generation failed:", err);
      if (downloadId) {
        setFailedDownloadId(downloadId);
        await apiClient
          .post(ENDPOINTS.RESUME_DOWNLOAD_FAIL(downloadId), {
            message: err?.message || "Client PDF generation failed",
          })
          .catch(() => {});
        toast.error(
          "PDF generation failed, but your payment/credit is safe! Use Retry or Recover PDF without extra payment."
        );
      } else {
        toast.error("Failed to generate PDF. You can also use the browser print option.");
      }
    } finally {
      if (sandbox && sandbox.parentNode) {
        sandbox.parentNode.removeChild(sandbox);
      }
      setIsDownloading(false);
    }
  };

  // Secure Pay-Per-Download Credit Check & PDF Generation
  const handleDownloadClick = async () => {
    if (isDownloading) return;
    if (!isLoggedIn) {
      setIsAuthModalOpen(true);
      return;
    }

    // Flush-save any pending local edits before verifying download credits so server snapshot matches 100%
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    let currentId = resumeData._id;
    const payload = {
      title: resumeData.title || `${resumeData.personalInfo.name || "My"}'s Resume`,
      headerTitle: resumeData.headerTitle,
      jobTitle: resumeData.jobTitle,
      templateId: resumeData.templateId,
      templateVersion: resumeData.templateVersion || "1.0.0",
      personalInfo: resumeData.personalInfo,
      visibility: resumeData.visibility,
      sectionOrder: resumeData.sectionOrder,
      objective: resumeData.objective,
      skills: resumeData.skills,
      skillGroups: resumeData.skillGroups,
      experience: resumeData.experience,
      projects: resumeData.projects,
      education: resumeData.education,
      certifications: resumeData.certifications,
      achievements: resumeData.achievements,
      volunteer: resumeData.volunteer,
      customSections: resumeData.customSections,
    };

    if (!currentId || currentId.startsWith("draft_")) {
      try {
        const saveRes = await apiClient.post(ENDPOINTS.RESUMES, payload);
        if (saveRes.data?.data?._id) {
          currentId = saveRes.data.data._id;
          const savedDoc = {
            ...resumeData,
            _id: currentId,
            revision: saveRes.data.data.revision || 1,
          };
          setResumeData(savedDoc);
          lastSavedDataRef.current = JSON.stringify(savedDoc);
          setSaveStatus("saved");
        }
      } catch (e) {
        currentId = `draft_${(resumeData.personalInfo.name || "resume").toLowerCase().replace(/\s+/g, "_")}`;
      }
    } else if (JSON.stringify(resumeData) !== lastSavedDataRef.current) {
      try {
        const updateRes = await apiClient.put(`${ENDPOINTS.RESUMES}/${currentId}`, {
          ...payload,
          clientRevision: resumeData.revision,
        });
        if (updateRes.data?.data?.revision) {
          const updatedDoc = { ...resumeData, revision: updateRes.data.data.revision };
          setResumeData(updatedDoc);
          lastSavedDataRef.current = JSON.stringify(updatedDoc);
          setSaveStatus("saved");
        }
      } catch (e) {
        // Proceed with snapshot payload even if autosave hit conflict/offline
      }
    }

    if (!currentId) {
      currentId = `draft_${Date.now()}`;
    }

    await requestDownloadWithCredit(currentId, handleDownloadPdf, resumeData);
  };

  // Download .tex (LaTeX markup)
  const handleDownloadTex = () => {
    const texContent = generateLatex(resumeData);
    const blob = new Blob([texContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(resumeData.personalInfo.name || "Resume").replace(/\s+/g, "_")}.tex`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("LaTeX (.tex) file downloaded!");
  };

  // Browser print
  const handleNativePrint = () => {
    window.print();
  };

  const TEMPLATES: { id: ResumeTemplateId; name: string; tag: string }[] = [
    { id: "classic_ats", name: "Classic ATS (LaTeX)", tag: "Recommended · Screenshot Match" },
    { id: "latex_developer", name: "LaTeX Developer (Exact)", tag: "Jake's Style · FontAwesome & Underlined" },
    { id: "traditional", name: "Traditional Standard", tag: "Academic & Formal" },
    { id: "executive", name: "Executive Corporate", tag: "Senior & Management" },
    { id: "minimal", name: "Minimalist Clean", tag: "Modern Swiss Design" },
    { id: "tech_compact", name: "Tech Modern", tag: "Software & Engineers" },
  ];

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-950">
      {/* ── TOP HEADER (MATCHING THE USER'S PURPLE/INDIGO SCREENSHOT) ── */}
      <header className="h-14 sm:h-16 bg-[#5046e5] text-white px-3 sm:px-6 flex items-center justify-between gap-2 shadow-md shrink-0 z-30 select-none">
        {/* Left Branding */}
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-extrabold text-sm sm:text-lg tracking-tight truncate">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">King Resume Builder</span>
            </div>
            <div className="hidden sm:block text-[10px] text-indigo-200 tracking-wider">
              Edit · Preview · Export
            </div>
          </div>

          {/* Autosave Status Pill */}
          <div className="hidden sm:flex items-center shrink-0">
            {saveStatus === "saving" && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/15 text-indigo-100 flex items-center gap-1.5 animate-pulse">
                <Loader2 className="w-3 h-3 animate-spin text-amber-300" />
                <span>Saving draft...</span>
              </span>
            )}
            {saveStatus === "saved" && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/20 text-emerald-200 flex items-center gap-1.5 border border-emerald-400/30">
                <Check className="w-3 h-3 text-emerald-300" />
                <span>All changes saved</span>
              </span>
            )}
            {saveStatus === "error" && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/20 text-amber-200 flex items-center gap-1.5 border border-amber-400/30" title="Offline buffer active - changes preserved locally">
                <CloudOff className="w-3 h-3 text-amber-300" />
                <span>Offline · Local buffer</span>
              </span>
            )}
            {saveStatus === "conflict" && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-rose-500/20 text-rose-200 flex items-center gap-1.5 border border-rose-400/30">
                <span>Conflict detected</span>
              </span>
            )}
          </div>

          {/* Action Pills: Sections, Format Toggles, Download */}
          <div className="hidden xl:flex items-center gap-1.5 ml-3">
            {/* Sections Dropdown Button */}
            <div className="relative">
              <button
                onClick={() => setIsSectionsMenuOpen(!isSectionsMenuOpen)}
                className="h-9 px-3 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>☰ Sections</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {isSectionsMenuOpen && (
                <div className="absolute left-0 top-11 w-64 rounded-2xl bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl border border-zinc-200 dark:border-zinc-800 p-2 z-50 text-xs">
                  <div className="px-2 py-1 mb-1 font-bold text-[10px] uppercase tracking-wider text-zinc-400 flex justify-between items-center border-b border-zinc-100 dark:border-zinc-800 pb-1.5">
                    <span>Reorder & Visibility</span>
                    <span className="text-[10px] lowercase text-zinc-400">order & eye</span>
                  </div>

                  {/* Header Fixed */}
                  <button
                    onClick={() => {
                      setActiveTab("header");
                      setIsSectionsMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg mb-1 flex items-center justify-between cursor-pointer ${
                      activeTab === "header"
                        ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 font-semibold"
                        : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span>Contact Header (Fixed)</span>
                    {activeTab === "header" && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                  </button>

                  {/* Dynamic Reorderable Sections */}
                  {(resumeData.sectionOrder && resumeData.sectionOrder.length > 0
                    ? resumeData.sectionOrder
                    : DEFAULT_SECTION_ORDER
                  ).map((secKey, idx, arr) => {
                    const meta = SECTION_METADATA[secKey];
                    const isVisible = resumeData.visibility[meta.visibilityKey] !== false;
                    return (
                      <div
                        key={secKey}
                        className={`flex items-center justify-between px-2 py-1.5 rounded-xl mb-0.5 group ${
                          activeTab === secKey
                            ? "bg-indigo-50/80 dark:bg-indigo-950/40 font-semibold text-indigo-700 dark:text-indigo-300"
                            : "hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                        }`}
                      >
                        <button
                          onClick={() => {
                            setActiveTab(secKey as ResumeSectionTab);
                            setIsSectionsMenuOpen(false);
                          }}
                          className="flex items-center gap-2 flex-1 text-left cursor-pointer truncate"
                        >
                          <span className="w-4 text-[10px] text-zinc-400 font-mono">#{idx + 1}</span>
                          <span className="truncate">{meta.label}</span>
                        </button>

                        <div className="flex items-center gap-0.5">
                          {/* Reorder Up */}
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveSection(secKey, "up");
                            }}
                            className={`p-1 rounded cursor-pointer ${
                              idx === 0
                                ? "text-zinc-300 dark:text-zinc-700 cursor-not-allowed"
                                : "text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                            }`}
                            title="Move section up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>

                          {/* Reorder Down */}
                          <button
                            type="button"
                            disabled={idx === arr.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveSection(secKey, "down");
                            }}
                            className={`p-1 rounded cursor-pointer ${
                              idx === arr.length - 1
                                ? "text-zinc-300 dark:text-zinc-700 cursor-not-allowed"
                                : "text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                            }`}
                            title="Move section down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>

                          {/* Visibility Toggle */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleVisibility(secKey);
                            }}
                            className={`p-1 rounded cursor-pointer ${
                              isVisible
                                ? "text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                : "text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                            }`}
                            title={isVisible ? "Hide section" : "Unhide section"}
                          >
                            {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Template Selector Button */}
            <div className="relative">
              <button
                onClick={() => setIsTemplateMenuOpen(!isTemplateMenuOpen)}
                className="h-9 px-3 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="capitalize">
                  {TEMPLATES.find((t) => t.id === resumeData.templateId)?.name.split(" ")[0] || "Template"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {isTemplateMenuOpen && (
                <div className="absolute left-0 top-11 w-64 rounded-xl bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xl border border-zinc-200 dark:border-zinc-800 p-1.5 z-50">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                    Select Template
                  </div>
                  {TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => handleTemplateSelect(tpl.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors flex flex-col cursor-pointer ${
                        resumeData.templateId === tpl.id
                          ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-bold"
                          : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{tpl.name}</span>
                        {resumeData.templateId === tpl.id && (
                          <Check className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-400 mt-0.5">{tpl.tag}</span>
                    </button>
                  ))}
                  <div className="p-1 border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    <button
                      onClick={() => {
                        setIsTemplateMenuOpen(false);
                        setIsGalleryOpen(true);
                      }}
                      className="w-full text-center py-1.5 rounded-md text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>Browse Full Gallery</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Gallery Quick Button */}
            <button
              onClick={() => setIsGalleryOpen(true)}
              className="h-9 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title="Open Template Gallery"
            >
              <Palette className="w-3.5 h-3.5 text-amber-300" />
              <span>Gallery</span>
            </button>

            {/* View format pills */}
            <div className="flex items-center bg-indigo-800/60 p-0.5 rounded-lg text-xs font-semibold">
              <button
                onClick={() => setPreviewFormat("html")}
                className={`px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  previewFormat === "html" ? "bg-white text-indigo-700 shadow-xs" : "text-white/80 hover:text-white"
                }`}
              >
                HTML
              </button>
              <button
                onClick={() => setPreviewFormat("pdf")}
                className={`px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  previewFormat === "pdf" ? "bg-white text-indigo-700 shadow-xs" : "text-white/80 hover:text-white"
                }`}
              >
                PDF
              </button>
              <button
                onClick={() => setPreviewFormat("tex")}
                className={`px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  previewFormat === "tex" ? "bg-white text-indigo-700 shadow-xs" : "text-white/80 hover:text-white"
                }`}
              >
                .tex
              </button>
            </div>

            {/* Download .tex */}
            <button
              onClick={handleDownloadTex}
              className="h-9 px-3 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Download LaTeX source file"
            >
              <FileCode className="w-3.5 h-3.5 text-amber-300" />
              <span>Download .tex</span>
            </button>

            {/* Download Credits / Admin Pill */}
            {isLoggedIn ? (
              <>
                <Link
                  href="/purchase-history"
                  className="h-9 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
                  title="Purchase History & 24h PDF Recovery"
                >
                  <FileText className="w-3.5 h-3.5 text-indigo-200" />
                  <span>Purchases</span>
                </Link>
                {isAdmin ? (
                  <Link
                    href="/admin?tab=pricing"
                    className="h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1.5 transition-colors border border-amber-400/40 shadow-xs"
                    title="Admin role: Free unlimited downloads · Click to manage pricing"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                    <span>Admin · Free Downloads</span>
                  </Link>
                ) : (
                  <button
                    onClick={() => setIsPaymentModalOpen(true)}
                    className="h-9 px-3 rounded-lg bg-indigo-800/80 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-indigo-400/25 shadow-xs"
                    title="View download credits or buy more"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                    <span>{credits} {credits === 1 ? "Credit" : "Credits"}</span>
                  </button>
                )}
              </>
            ) : null}

            {/* Primary Download PDF */}
            <button
              onClick={handleDownloadClick}
              disabled={isDownloading}
              className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-100 text-[#5046e5] text-xs font-bold shadow-md flex items-center gap-1.5 transition-all hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#5046e5]" />
              <span>{isDownloading ? "Generating..." : "Download PDF"}</span>
            </button>
          </div>
        </div>

        {/* Right Actions: Template Switcher on Mobile, Reset Button */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Mobile/Tablet Download Credits Pill */}
          {isLoggedIn ? (
            isAdmin ? (
              <Link
                href="/admin?tab=pricing"
                className="xl:hidden h-8 px-2 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-bold flex items-center gap-1 border border-amber-400/40"
                title="Admin Free Downloads"
              >
                <Sparkles className="w-3 h-3 text-amber-400 fill-amber-400" />
                <span>Admin</span>
              </Link>
            ) : (
              <button
                onClick={() => setIsPaymentModalOpen(true)}
                className="xl:hidden h-8 px-2.5 rounded-lg bg-indigo-800/80 text-white text-xs font-semibold flex items-center gap-1 border border-indigo-400/25"
                title="View download credits or buy more"
              >
                <Zap className="w-3 h-3 text-amber-300 fill-amber-300" />
                <span>{credits}</span>
              </button>
            )
          ) : null}

          {/* Mobile/Tablet Download PDF button */}
          <button
            onClick={handleDownloadClick}
            disabled={isDownloading}
            className="xl:hidden h-8 px-2.5 sm:px-3 rounded-lg bg-white text-indigo-600 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloading ? "..." : "PDF"}</span>
          </button>

          {/* Reset button (matching screenshot) */}
          <button
            onClick={handleReset}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg border border-white/20 hover:bg-white/10 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Reset to default sample data"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      {/* ── MOBILE / TABLET SECONDARY TOOLBAR (< xl) ── */}
      <div className="xl:hidden bg-[#4338ca] text-white px-3 py-1.5 flex items-center justify-between gap-2 border-t border-white/10 shrink-0 z-20 select-none flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Mobile Sections Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setIsSectionsMenuOpen(!isSectionsMenuOpen);
                setIsTemplateMenuOpen(false);
              }}
              className="h-8 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>☰ Sections</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {isSectionsMenuOpen && (
              <div className="fixed left-3 right-3 top-24 sm:absolute sm:left-0 sm:right-auto sm:top-10 sm:w-64 rounded-2xl bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl border border-zinc-200 dark:border-zinc-800 p-2 z-50 text-xs max-h-[70vh] overflow-y-auto">
                <div className="px-2 py-1 mb-1 font-bold text-[10px] uppercase tracking-wider text-zinc-400 flex justify-between items-center border-b border-zinc-100 dark:border-zinc-800 pb-1.5">
                  <span>Reorder & Visibility</span>
                  <button
                    type="button"
                    onClick={() => setIsSectionsMenuOpen(false)}
                    className="sm:hidden p-0.5 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  onClick={() => {
                    setActiveTab("header");
                    setMobileView("edit");
                    setIsSectionsMenuOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg mb-1 flex items-center justify-between cursor-pointer ${
                    activeTab === "header"
                      ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 font-semibold"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <span>Contact Header (Fixed)</span>
                  {activeTab === "header" && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                </button>

                {(resumeData.sectionOrder && resumeData.sectionOrder.length > 0
                  ? resumeData.sectionOrder
                  : DEFAULT_SECTION_ORDER
                ).map((secKey, idx, arr) => {
                  const meta = SECTION_METADATA[secKey];
                  const isVisible = resumeData.visibility[meta.visibilityKey] !== false;
                  return (
                    <div
                      key={secKey}
                      className={`flex items-center justify-between px-2 py-1.5 rounded-xl mb-0.5 ${
                        activeTab === secKey
                          ? "bg-indigo-50/80 dark:bg-indigo-950/40 font-semibold text-indigo-700 dark:text-indigo-300"
                          : "hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                      }`}
                    >
                      <button
                        onClick={() => {
                          setActiveTab(secKey as ResumeSectionTab);
                          setMobileView("edit");
                          setIsSectionsMenuOpen(false);
                        }}
                        className="flex items-center gap-2 flex-1 text-left cursor-pointer truncate"
                      >
                        <span className="w-4 text-[10px] text-zinc-400 font-mono">#{idx + 1}</span>
                        <span className="truncate">{meta.label}</span>
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSection(secKey, "up");
                          }}
                          className={`p-1 rounded cursor-pointer ${
                            idx === 0
                              ? "text-zinc-300 dark:text-zinc-700 cursor-not-allowed"
                              : "text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                          }`}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arr.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSection(secKey, "down");
                          }}
                          className={`p-1 rounded cursor-pointer ${
                            idx === arr.length - 1
                              ? "text-zinc-300 dark:text-zinc-700 cursor-not-allowed"
                              : "text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                          }`}
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleVisibility(secKey);
                          }}
                          className={`p-1 rounded cursor-pointer ${
                            isVisible
                              ? "text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                              : "text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                          }`}
                        >
                          {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mobile Template Selector */}
          <div className="relative">
            <button
              onClick={() => {
                setIsTemplateMenuOpen(!isTemplateMenuOpen);
                setIsSectionsMenuOpen(false);
              }}
              className="h-8 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="capitalize">
                {TEMPLATES.find((t) => t.id === resumeData.templateId)?.name.split(" ")[0] || "Template"}
              </span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {isTemplateMenuOpen && (
              <div className="fixed left-3 right-3 top-24 sm:absolute sm:left-0 sm:right-auto sm:top-10 sm:w-64 rounded-xl bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xl border border-zinc-200 dark:border-zinc-800 p-1.5 z-50">
                <div className="px-3 py-1.5 text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Select Template</span>
                  <button
                    type="button"
                    onClick={() => setIsTemplateMenuOpen(false)}
                    className="sm:hidden p-0.5 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    onClick={() => handleTemplateSelect(tpl.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors flex flex-col cursor-pointer ${
                      resumeData.templateId === tpl.id
                        ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-bold"
                        : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span>{tpl.name}</span>
                      {resumeData.templateId === tpl.id && (
                        <Check className="w-3.5 h-3.5 text-indigo-600" />
                      )}
                    </div>
                    <span className="text-[10px] text-zinc-400 mt-0.5">{tpl.tag}</span>
                  </button>
                ))}
                <div className="p-1 border-t border-zinc-100 dark:border-zinc-800 mt-1">
                  <button
                    onClick={() => {
                      setIsTemplateMenuOpen(false);
                      setIsGalleryOpen(true);
                    }}
                    className="w-full text-center py-1.5 rounded-md text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>Browse Full Gallery</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Gallery Button */}
          <button
            onClick={() => setIsGalleryOpen(true)}
            className="h-8 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden xs:inline sm:inline">Gallery</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Format Toggle */}
          <div className="flex items-center bg-indigo-900/60 p-0.5 rounded-lg text-[11px] font-semibold">
            <button
              onClick={() => {
                setPreviewFormat("html");
                setMobileView("preview");
              }}
              className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                previewFormat === "html" ? "bg-white text-indigo-700 shadow-xs" : "text-white/80 hover:text-white"
              }`}
            >
              HTML
            </button>
            <button
              onClick={() => {
                setPreviewFormat("pdf");
                setMobileView("preview");
              }}
              className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                previewFormat === "pdf" ? "bg-white text-indigo-700 shadow-xs" : "text-white/80 hover:text-white"
              }`}
            >
              PDF
            </button>
            <button
              onClick={() => {
                setPreviewFormat("tex");
                setMobileView("preview");
              }}
              className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                previewFormat === "tex" ? "bg-white text-indigo-700 shadow-xs" : "text-white/80 hover:text-white"
              }`}
            >
              .tex
            </button>
          </div>

          {/* Download .tex */}
          <button
            onClick={handleDownloadTex}
            className="h-8 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            title="Download LaTeX source file"
          >
            <FileCode className="w-3.5 h-3.5 text-amber-300" />
            <span>.tex</span>
          </button>

          {isLoggedIn && (
            <Link
              href="/purchase-history"
              className="h-8 px-2.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-700 text-[11px] font-semibold flex items-center gap-1 transition-colors"
              title="Purchase History & 24h PDF Recovery"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-200" />
              <span className="hidden sm:inline">Purchases</span>
            </Link>
          )}
        </div>
      </div>

      {/* ── MOBILE VIEW SWITCHER (Edit vs Live Preview) ── */}
      <div className="md:hidden grid grid-cols-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shrink-0 z-10">
        <button
          type="button"
          onClick={() => setMobileView("edit")}
          className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
            mobileView === "edit"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20"
              : "border-transparent text-zinc-500 dark:text-zinc-400"
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Edit Resume</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileView("preview")}
          className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
            mobileView === "preview"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20"
              : "border-transparent text-zinc-500 dark:text-zinc-400"
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Live Preview</span>
        </button>
      </div>

      {/* ── MAIN WORKSPACE (SPLIT 2-COLUMN LAYOUT) ── */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
        {/* ── LEFT PANEL: FORM EDITOR ── */}
        <div
          className={`${
            mobileView === "edit" ? "flex" : "hidden"
          } md:flex w-full md:w-1/2 lg:w-[48%] h-full flex-col md:border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden min-w-0`}
        >
          <ResumeForm
            data={resumeData}
            onChange={setResumeData}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />
        </div>

        {/* ── RIGHT PANEL: LIVE PDF PREVIEW (SCREENSHOT MATCH!) ── */}
        <div
          ref={previewContainerRef}
          className={`${
            mobileView === "preview" ? "flex" : "hidden"
          } md:flex w-full md:w-1/2 lg:w-[52%] h-full flex-col bg-zinc-800 text-white overflow-hidden min-w-0`}
        >
          {/* Preview Toolbar (Matching Screenshot Header) */}
          <div className="h-10 bg-zinc-900 border-b border-zinc-700/80 px-2.5 sm:px-4 flex items-center justify-between gap-2 text-xs text-zinc-300 shrink-0 select-none">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="hidden sm:inline font-bold tracking-wider text-[11px] text-zinc-400 uppercase shrink-0">
                PDF Preview
              </span>
              <span className="hidden sm:inline text-zinc-600">|</span>
              <span className="text-[11px] text-zinc-400 capitalize truncate">
                {TEMPLATES.find((t) => t.id === resumeData.templateId)?.name}
              </span>
            </div>

            {/* Center: Zoom Controls */}
            <div className="flex items-center gap-1 bg-zinc-800 px-2 py-0.5 rounded-md border border-zinc-700 shrink-0">
              <button
                onClick={() => {
                  userZoomedRef.current = true;
                  setZoomLevel((z) => Math.max(z - 10, 30));
                }}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <span className="text-[11px] font-mono min-w-10 text-center">{zoomLevel}%</span>
              <button
                onClick={() => {
                  userZoomedRef.current = true;
                  setZoomLevel((z) => Math.min(z + 10, 150));
                }}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
            </div>

            {/* Right: Dimension & Print */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] text-zinc-400 hidden lg:inline">
                A4 — 210 × 297 mm
              </span>
              <button
                onClick={handleNativePrint}
                className="p-1.5 text-zinc-400 hover:text-white rounded hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Print Document"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {failedDownloadId && (
            <div className="bg-amber-950/80 border-b border-amber-700/60 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-100 shrink-0 flex-wrap">
              <span>PDF generation interrupted — your payment is safe (0 extra charges).</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={() => handleDownloadPdf(failedDownloadId)}
                  className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-[11px] cursor-pointer"
                >
                  Retry PDF
                </button>
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={async () => {
                    try {
                      setIsDownloading(true);
                      const res = await apiClient.get(ENDPOINTS.RESUME_DOWNLOAD_FILE(failedDownloadId), {
                        responseType: "blob",
                      });
                      const url = URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = `${(resumeData.personalInfo.name || "Resume").replace(/\s+/g, "_")}.pdf`;
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                      URL.revokeObjectURL(url);
                      setFailedDownloadId(null);
                      toast.success("PDF recovered and downloaded!");
                    } catch {
                      toast.error("Server recovery failed. Please try from Purchase History.");
                    } finally {
                      setIsDownloading(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-[11px] border border-amber-500/40 cursor-pointer"
                >
                  Recover from Server
                </button>
              </div>
            </div>
          )}

          {/* Paper View Container */}
          <div
            ref={previewViewportRef}
            className="flex-1 overflow-auto p-3 sm:p-8 flex justify-center items-start bg-zinc-850"
          >
            {previewFormat === "tex" ? (
              <div className="w-full max-w-2xl bg-zinc-950 p-4 sm:p-6 rounded-xl border border-zinc-800 font-mono text-xs text-emerald-400 overflow-x-auto shadow-2xl">
                <div className="flex justify-between items-center gap-2 pb-3 mb-3 border-b border-zinc-800">
                  <span className="text-zinc-400 font-bold truncate">LaTeX (.tex) Source Output</span>
                  <button
                    onClick={handleDownloadTex}
                    className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-sans font-bold cursor-pointer shrink-0"
                  >
                    Download .tex
                  </button>
                </div>
                <pre className="whitespace-pre-wrap break-words">{generateLatex(resumeData)}</pre>
              </div>
            ) : (
              <div
                style={{
                  width: `${Math.round(794 * (zoomLevel / 100))}px`,
                  height: `${Math.round(paperHeight * (zoomLevel / 100))}px`,
                }}
                className="shrink-0"
              >
                <div
                  ref={paperMeasureRef}
                  style={{
                    width: "794px",
                    transform: `scale(${zoomLevel / 100})`,
                    transformOrigin: "top left",
                    transition: "transform 0.15s ease-out",
                  }}
                >
                  <ResumePreview data={resumeData} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centralized Template Gallery Modal */}
      {isGalleryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Palette className="w-5 h-5 text-indigo-600" />
                  <span>Resume Template Gallery</span>
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Choose any layout. Your data is 100% preserved when switching templates.
                </p>
              </div>
              <button
                onClick={() => setIsGalleryOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Template Grid */}
            <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {RESUME_TEMPLATES.map((tpl) => {
                const isSelected = resumeData.templateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    onClick={() => {
                      handleTemplateSelect(tpl.id);
                      setIsGalleryOpen(false);
                    }}
                    className={`rounded-xl border p-4 flex flex-col justify-between cursor-pointer transition-all hover:shadow-md ${
                      isSelected
                        ? "border-indigo-600 ring-2 ring-indigo-500/20 bg-indigo-50/40 dark:bg-indigo-950/20"
                        : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 bg-white dark:bg-zinc-900"
                    }`}
                  >
                    <div>
                      {/* Top Badges */}
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                          {tpl.isFree ? "Free Included" : "Pro"}
                        </span>
                        {tpl.badge && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400">
                            {tpl.badge}
                          </span>
                        )}
                      </div>

                      {/* Title & Tag */}
                      <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                        {tpl.name}
                      </h4>
                      <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium mt-0.5">
                        {tpl.tag}
                      </p>

                      {/* Description */}
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2 line-clamp-3">
                        {tpl.description}
                      </p>

                      {/* Recommended For */}
                      <div className="mt-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">Best for: </span>
                        {tpl.recommendedFor}
                      </div>
                    </div>

                    {/* Action */}
                    <button
                      className={`mt-4 w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-indigo-50 hover:text-indigo-600"
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Active Template</span>
                        </>
                      ) : (
                        <span>Use This Template</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Resume Download Credits Payment Modal */}
      <ResumePaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        plans={plans}
        currentCredits={credits}
        activePackId={activePackId}
        onSelectPack={purchasePack}
        isProcessing={isPaying}
      />

      {/* Guest Authentication Prompt Modal */}
      <ResumeAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
    </div>
  );
}

// LaTeX Generator Helper
function generateLatex(data: IResumeData): string {
  const {
    personalInfo,
    visibility = {},
    objective,
    skillGroups,
    experience,
    projects,
    education,
    certifications,
    achievements,
  } = data;

  const escapeLatex = (str?: string) => {
    if (!str) return "";
    let clean = str
      .replace(/&/g, "\\&")
      .replace(/%/g, "\\%")
      .replace(/\$/g, "\\$")
      .replace(/#/g, "\\#")
      .replace(/~/g, "\\textasciitilde{}");

    // Convert markdown highlights to proper LaTeX commands
    clean = clean.replace(/==(.*?)==/g, "\\colorbox{yellow}{$1}");
    clean = clean.replace(/\*\*(.*?)\*\*/g, "\\textbf{$1}");
    clean = clean.replace(/\*(.*?)\*/g, "\\textit{$1}");
    clean = clean.replace(/__(.*?)__/g, "\\underline{$1}");

    return clean;
  };

  if (data.templateId === "latex_developer") {
    const getFaIcon = (label: string, url: string) => {
      const lower = `${label} ${url}`.toLowerCase();
      if (lower.includes("github")) return "\\faGithub";
      if (lower.includes("linkedin")) return "\\faLinkedin";
      return "\\faGlobe";
    };

    const contactLinksTex = [
      visibility.showPhone !== false && personalInfo.phone
        ? `\\href{tel:${escapeLatex(personalInfo.phone)}}{\\raisebox{-0.1\\height}\\faPhone\\ \\underline{${escapeLatex(personalInfo.phone)}}}`
        : "",
      visibility.showEmail !== false && personalInfo.email
        ? `\\href{mailto:${escapeLatex(personalInfo.email)}}{\\raisebox{-0.2\\height}\\faEnvelope\\ \\underline{${escapeLatex(personalInfo.email)}}}`
        : "",
      ...(personalInfo.customLinks || []).map(
        (l) =>
          `\\href{${l.url}}{\\raisebox{-0.2\\height}${getFaIcon(l.label, l.url)}\\ \\underline{${escapeLatex(l.label || l.url)}}}`
      ),
    ]
      .filter(Boolean)
      .join(" ~ \n    ");

    const sectionsTex = (
      data.sectionOrder && data.sectionOrder.length > 0 ? data.sectionOrder : DEFAULT_SECTION_ORDER
    )
      .map((secKey) => {
        switch (secKey) {
          case "summary":
            if (visibility.showObjective === false || !objective) return "";
            return `
%-----------SUMMARY-----------
\\section{SUMMARY}
  \\resumeSubHeadingListStart
    \\resumeItem{\\normalsize{${escapeLatex(objective)}}}
  \\resumeSubHeadingListEnd
`;

          case "education":
            if (visibility.showEducation === false || !education?.length) return "";
            return `
%-----------EDUCATION-----------
\\section{EDUCATION}
  \\resumeSubHeadingListStart
${education
  .map(
    (edu) => `    \\resumeSubheading
      {${escapeLatex(edu.board || edu.qualification)}}{${escapeLatex(edu.year)}}
      {${escapeLatex(edu.board ? edu.qualification : "")}${edu.percentage ? `${edu.board ? " - " : ""}${escapeLatex(edu.percentage)}` : ""}}{${escapeLatex(edu.board && edu.percentage ? edu.percentage : "")}}`
  )
  .join("\n")}
  \\resumeSubHeadingListEnd
`;

          case "projects":
            if (visibility.showProjects === false || !projects?.length) return "";
            return `
%-----------PROJECTS-----------
\\section{PROJECTS}
\\vspace{-1pt}
\\resumeSubHeadingListStart
${projects
  .map((proj) => {
    const titlePart = proj.link
      ? `\\href{${proj.link}}{\\textbf{\\large{\\underline{${escapeLatex(proj.title)}}}}} \n\\href{${proj.link}}{\\raisebox{-0.1\\height}\\faExternalLink }`
      : `\\textbf{\\large{\\underline{${escapeLatex(proj.title)}}}}`;
    const techPart = proj.techStack ? ` \n$|$ \\large{\\underline{${escapeLatex(proj.techStack)}}}` : "";
    const bullets = (proj.points || [])
      .filter((p) => p.trim())
      .map((p) => `\\resumeItem{\\normalsize{${escapeLatex(p)}}}`)
      .join("\n");
    return `
\\resumeProjectHeading
{${titlePart}${techPart}}{${escapeLatex(proj.duration || "")}}\\\\

\\resumeItemListStart
${bullets}
\\resumeItemListEnd`;
  })
  .join("\n\n\\vspace{-10pt}\n")}

\\resumeSubHeadingListEnd
`;

          case "experience":
            if (visibility.showExperience === false || !experience?.length) return "";
            return `
%-----------EXPERIENCE-----------
\\section{EXPERIENCE}
\\resumeSubHeadingListStart
${experience
  .map((exp) => {
    const pts = (exp.points || (exp.details ? exp.details.split("\n") : []))
      .filter((p) => p.trim())
      .map((p) => `\\resumeItem{${escapeLatex(p)}}`)
      .join("\n");
    return `
\\resumeSubheading
{${escapeLatex(exp.company || "")}}{${escapeLatex(exp.duration || "")}}
{${escapeLatex(exp.title || "")}}{${escapeLatex(exp.location || "")}}
\\resumeItemListStart
${pts}
\\resumeItemListEnd`;
  })
  .join("\n\n\\vspace{1pt}\n")}

\\resumeSubHeadingListEnd
\\vspace{-12pt}
`;

          case "skills":
            if (visibility.showSkills === false || (!skillGroups?.length && !data.skills?.length)) return "";
            return `
%-----------PROGRAMMING SKILLS-----------
\\section{TECHNICAL SKILLS}
 \\begin{itemize}[leftmargin=0.15in, label={}]
    \\small{\\item{
    ${
      skillGroups?.length
        ? skillGroups
            .map(
              (sg) =>
                `\\textbf{\\normalsize{${escapeLatex(sg.category)}:}}{ \\normalsize{${escapeLatex(sg.skills)}}} \\\\`
            )
            .join("\n     ")
        : `\\textbf{\\normalsize{Skills:}}{ \\normalsize{${escapeLatex((data.skills || []).join(", "))}}}`
    }
    }}
 \\end{itemize}
 \\vspace{-15pt}
`;

          case "certifications":
            if (visibility.showCertifications === false || !certifications?.length) return "";
            return `
%-----------CERTIFICATIONS-----------
\\section{CERTIFICATIONS}
  \\resumeSubHeadingListStart
    \\resumeItemListStart
${certifications
  .map(
    (c) =>
      `      \\resumeItem{\\normalsize{\\textbf{${escapeLatex(c.name)}}${c.issuer ? ` -- ${escapeLatex(c.issuer)}` : ""}${c.date ? ` (${escapeLatex(c.date)})` : ""}}}`
  )
  .join("\n")}
    \\resumeItemListEnd
  \\resumeSubHeadingListEnd
`;

          case "achievements":
            if (visibility.showAchievements === false || !achievements?.length) return "";
            return `
%-----------ACHIEVEMENTS-----------
\\section{ACHIEVEMENTS}
  \\resumeSubHeadingListStart
    \\resumeItemListStart
${achievements.map((a) => `      \\resumeItem{\\normalsize{${escapeLatex(a.text)}}}`).join("\n")}
    \\resumeItemListEnd
  \\resumeSubHeadingListEnd
`;

          case "volunteer":
            if (visibility.showVolunteer === false || !data.volunteer?.length) return "";
            return `
%-----------INVOLVEMENT---------------
\\section{INTERESTS \\& INVOLVEMENT}
    \\resumeSubHeadingListStart
        \\resumeItemListStart
${data.volunteer
  .map(
    (v) =>
      `            \\resumeItem{\\normalsize{\\textbf{${escapeLatex(v.role)}}${v.organization ? ` -- ${escapeLatex(v.organization)}` : ""}${v.duration ? ` (${escapeLatex(v.duration)})` : ""}${v.details ? `: ${escapeLatex(v.details)}` : ""}}}`
  )
  .join("\n")}
        \\resumeItemListEnd
    \\resumeSubHeadingListEnd
 \\vspace{-11pt}
`;

          default:
            return "";
        }
      })
      .filter(Boolean)
      .join("\n");

    return `\\documentclass[letterpaper,11pt]{article}

\\usepackage{latexsym}
\\usepackage[empty]{fullpage}
\\usepackage{titlesec}
\\usepackage{marvosym}
\\usepackage[usenames,dvipsnames]{color}
\\usepackage{verbatim}
\\usepackage{enumitem}
\\usepackage[hidelinks]{hyperref}
\\usepackage[english]{babel}
\\usepackage{tabularx}
\\usepackage{fontawesome5}
\\usepackage{multicol}
\\usepackage{graphicx}
\\setlength{\\multicolsep}{-3.0pt}
\\setlength{\\columnsep}{-1pt}
\\input{glyphtounicode}

\\RequirePackage{tikz}
\\RequirePackage{xcolor}
\\RequirePackage{fontawesome}
\\usepackage{tikz}
\\usetikzlibrary{svg.path}

\\definecolor{cvblue}{HTML}{0E5484}
\\definecolor{black}{HTML}{130810}
\\definecolor{darkcolor}{HTML}{0F4539}
\\definecolor{cvgreen}{HTML}{3BD80D}
\\definecolor{taggreen}{HTML}{00E278}
\\definecolor{SlateGrey}{HTML}{2E2E2E}
\\definecolor{LightGrey}{HTML}{666666}
\\colorlet{name}{black}
\\colorlet{tagline}{darkcolor}
\\colorlet{heading}{darkcolor}
\\colorlet{headingrule}{cvblue}
\\colorlet{accent}{darkcolor}
\\colorlet{emphasis}{SlateGrey}
\\colorlet{body}{LightGrey}

% Adjust margins
\\addtolength{\\oddsidemargin}{-0.6in}
\\addtolength{\\evensidemargin}{-0.5in}
\\addtolength{\\textwidth}{1.19in}
\\addtolength{\\topmargin}{-.7in}
\\addtolength{\\textheight}{1.4in}

\\urlstyle{same}

\\raggedbottom
\\raggedright
\\setlength{\\tabcolsep}{0in}

% Sections formatting
\\titleformat{\\section}{
  \\vspace{-4pt}\\scshape\\raggedright\\large\\bfseries
}{}{0em}{}[\\color{black}\\titlerule \\vspace{-5pt}]

% Ensure that generate pdf is machine readable/ATS parsable
\\pdfgentounicode=1

%-------------------------
% Custom commands
\\newcommand{\\resumeItem}[1]{
  \\item\\small{
    {#1 \\vspace{-2pt}}
  }
}

\\newcommand{\\classesList}[4]{
    \\item\\small{
        {#1 #2 #3 #4 \\vspace{-2pt}}
  }
}

\\newcommand{\\resumeSubheading}[4]{
  \\vspace{-2pt}\\item
    \\begin{tabular*}{1.0\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}
      \\textbf{\\large#1} & \\textbf{\\small #2} \\\\
      \\textit{\\large#3} & \\textit{\\small #4} \\\\
    \\end{tabular*}\\vspace{-7pt}
}

\\newcommand{\\resumeSubSubheading}[2]{
    \\item
    \\begin{tabular*}{0.97\\textwidth}{l@{\\extracolsep{\\fill}}r}
      \\textit{\\small#1} & \\textit{\\small #2} \\\\
    \\end{tabular*}\\vspace{-7pt}
}

\\newcommand{\\resumeProjectHeading}[2]{
    \\item
    \\begin{tabular*}{1.001\\textwidth}{l@{\\extracolsep{\\fill}}r}
      \\small#1 & \\textbf{\\small #2}\\\\
    \\end{tabular*}\\vspace{-7pt}
}

\\newcommand{\\resumeSubItem}[1]{\\resumeItem{#1}\\vspace{-4pt}}

\\renewcommand\\labelitemi{$\\vcenter{\\hbox{\\tiny$\\bullet$}}$}
\\renewcommand\\labelitemii{$\\vcenter{\\hbox{\\tiny$\\bullet$}}$}

\\newcommand{\\resumeSubHeadingListStart}{\\begin{itemize}[leftmargin=0.0in, label={}]}
\\newcommand{\\resumeSubHeadingListEnd}{\\end{itemize}}
\\newcommand{\\resumeItemListStart}{\\begin{itemize}}
\\newcommand{\\resumeItemListEnd}{\\end{itemize}\\vspace{-5pt}}

\\newcommand\\sbullet[1][.5]{\\mathbin{\\vcenter{\\hbox{\\scalebox{#1}{$\\bullet$}}}}}

%-------------------------------------------
%%%%%%  RESUME STARTS HERE  %%%%%%%%%%%%%%%%%%%%%%%%%%%%

\\begin{document}

%----------HEADING----------
\\begin{center}
    {\\Huge \\scshape ${escapeLatex(personalInfo.name || "Your Name")}} \\\\ \\vspace{1pt}
    ${visibility.showAddress !== false && personalInfo.address ? `${escapeLatex(personalInfo.address)} \\\\ \\vspace{1pt}` : ""}
    \\small ${contactLinksTex}
\\end{center}
${sectionsTex}
\\end{document}
`;
  }

  return `%-------------------------
% Resume in LaTeX
% Generated by King Resume Builder
%------------------------

\\documentclass[letterpaper,11pt]{article}
\\usepackage{latexsym}
\\usepackage[empty]{fullpage}
\\usepackage{titlesec}
\\usepackage{marvosym}
\\usepackage[usenames,dvipsnames]{color}
\\usepackage{verbatim}
\\usepackage{enumitem}
\\usepackage[hidelinks]{hyperref}
\\usepackage{fancyhdr}
\\usepackage[english]{babel}
\\usepackage{tabularx}

\\pagestyle{fancy}
\\fancyhf{}
\\renewcommand{\\headrulewidth}{0pt}
\\renewcommand{\\footrulewidth}{0pt}

\\addtolength{\\oddsidemargin}{-0.5in}
\\addtolength{\\evensidemargin}{-0.5in}
\\addtolength{\\textwidth}{1in}
\\addtolength{\\topmargin}{-.5in}
\\addtolength{\\textheight}{1.0in}

\\urlstyle{same}
\\raggedbottom
\\raggedright
\\setlength{\\tabcolsep}{0in}

\\titleformat{\\section}{
  \\vspace{-4pt}\\scshape\\raggedright\\large
}{}{0em}{}[\\color{black}\\titlerule \\vspace{-5pt}]

\\begin{document}

%----------HEADING----------
\\begin{center}
    \\textbf{\\Huge \\scshape ${escapeLatex(personalInfo.name || "Your Name")}} \\\\ \\vspace{1pt}
    \\small ${escapeLatex(personalInfo.phone || "")} $|$ \\href{mailto:${escapeLatex(personalInfo.email)}}{${escapeLatex(personalInfo.email || "")}} $|$ ${escapeLatex(personalInfo.address || "")} 
    ${personalInfo.customLinks?.map((l) => `$|$ \\href{${l.url}}{${escapeLatex(l.label)}}`).join(" ") || ""}
\\end{center}

${(data.sectionOrder && data.sectionOrder.length > 0 ? data.sectionOrder : DEFAULT_SECTION_ORDER)
  .map((secKey) => {
    switch (secKey) {
      case "summary":
        if (visibility.showObjective === false || !objective) return "";
        return `
%-----------PROFESSIONAL SUMMARY-----------
\\section{Professional Summary}
${escapeLatex(objective)}
`;

      case "skills":
        if (visibility.showSkills === false || (!skillGroups?.length && !data.skills?.length)) return "";
        return `
%-----------TECHNICAL SKILLS-----------
\\section{Technical Skills}
\\begin{itemize}[leftmargin=0.15in, label={}]
    \\small{\\item{
        ${skillGroups?.map((sg) => `\\textbf{${escapeLatex(sg.category)}}{: ${escapeLatex(sg.skills)}} \\\\`).join("\n        ") || ""}
    }}
\\end{itemize}
`;

      case "experience":
        if (visibility.showExperience === false || !experience?.length) return "";
        return `
%-----------EXPERIENCE-----------
\\section{Professional Experience}
\\begin{itemize}[leftmargin=0.15in, label={}]
${experience?.map((exp) => `  \\item
    \\begin{tabular*}{0.97\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}
      \\textbf{${escapeLatex(exp.company || "")}} & ${escapeLatex(exp.duration || "")} \\\\
      \\textit{\\small ${escapeLatex(exp.title || "")}${exp.location ? ` - ${escapeLatex(exp.location)}` : ""}} & \\\\
    \\end{tabular*}\\vspace{-7pt}
    \\begin{itemize}
      ${(exp.points || (exp.details ? exp.details.split("\n") : [])).filter((p) => p.trim()).map((p) => `\\item \\small{${escapeLatex(p)}}`).join("\n      ")}
    \\end{itemize}`).join("\n")}
\\end{itemize}
`;

      case "projects":
        if (visibility.showProjects === false || !projects?.length) return "";
        return `
%-----------PROJECTS-----------
\\section{Projects}
\\begin{itemize}[leftmargin=0.15in, label={}]
${projects?.map((proj) => `  \\item
    \\begin{tabular*}{0.97\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}
      \\textbf{${escapeLatex(proj.title || "")}} ${proj.techStack ? `$|$ \\textit{\\small ${escapeLatex(proj.techStack)}}` : ""} & ${escapeLatex(proj.duration || "")} \\\\
    \\end{tabular*}\\vspace{-7pt}
    \\begin{itemize}
      ${(proj.points || []).map((p) => `\\item \\small{${escapeLatex(p)}}`).join("\n      ")}
    \\end{itemize}`).join("\n")}
\\end{itemize}
`;

      case "education":
        if (visibility.showEducation === false || !education?.length) return "";
        return `
%-----------EDUCATION-----------
\\section{Education}
\\begin{itemize}[leftmargin=0.15in, label={}]
${education?.map((edu) => `  \\item
    \\begin{tabular*}{0.97\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}
      \\textbf{${escapeLatex(edu.qualification || "")}} & ${escapeLatex(edu.year || "")} \\\\
      \\textit{\\small ${escapeLatex(edu.board || "")}} & \\textit{\\small ${escapeLatex(edu.percentage || "")}} \\\\
    \\end{tabular*}\\vspace{-7pt}`).join("\n")}
\\end{itemize}
`;

      case "certifications":
        if (visibility.showCertifications === false || !certifications?.length) return "";
        return `
%-----------CERTIFICATIONS-----------
\\section{Certifications}
\\begin{itemize}[leftmargin=0.15in, label={}]
${certifications?.map((c) => `  \\item \\small{\\textbf{${escapeLatex(c.name)}}${c.issuer ? ` -- ${escapeLatex(c.issuer)}` : ""}${c.date ? ` (${escapeLatex(c.date)})` : ""}}`).join("\n")}
\\end{itemize}
`;

      case "achievements":
        if (visibility.showAchievements === false || !achievements?.length) return "";
        return `
%-----------ACHIEVEMENTS-----------
\\section{Achievements}
\\begin{itemize}[leftmargin=0.15in, label={}]
${achievements?.map((a) => `  \\item \\small{${escapeLatex(a.text)}}`).join("\n")}
\\end{itemize}
`;

      default:
        return "";
    }
  })
  .filter(Boolean)
  .join("\n")}

\\end{document}
`;
}
