import React, { useState, useMemo } from 'react';
import JSZip from 'jszip';
import { ImageUploader } from './components/ImageUploader';
import { Button } from './components/Button';
import { ImageData, SwapTask, GenerationStatus, GeneratedResult, TextAnalysisItem, MarketingSuggestion } from './types';
import { fileToBase64, generateId } from './services/utils';
import { generateProductSwap, analyzeImageText, generateMarketingSuggestions } from './services/bailianService';
import { Trash2, Download, RefreshCw, Wand2, Image as ImageIcon, ArrowRight, X, ZoomIn, CheckSquare, Square, Archive, FileSpreadsheet, ChevronDown, ChevronUp, Settings, Sparkles, Layout, Layers, Languages, SearchCheck, TrendingUp, AlertTriangle, CheckCircle, ImagePlus, History, PenTool, Hammer, Copy, Lightbulb, Loader2, Eraser, Type, Image as ImageLucide } from 'lucide-react';

const App: React.FC = () => {
  // State
  const [sourceImages, setSourceImages] = useState<ImageData[]>([]);
  const [referenceImages, setReferenceImages] = useState<ImageData[]>([]);
  const [tasks, setTasks] = useState<SwapTask[]>([]);
  const [prompt, setPrompt] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
  const [apiKey, setApiKey] = useState<string>("");
  
  // Mapping State
  const [showMappingConfig, setShowMappingConfig] = useState(false);
  const [mappingInput, setMappingInput] = useState("");
  const [onlyDownloadMapped, setOnlyDownloadMapped] = useState(false);

  // Regeneration Modal State
  const [regenModal, setRegenModal] = useState<{ 
    isOpen: boolean; 
    task: SwapTask | null; 
    prompt: string;
    mode: 'ORIGINAL' | 'CURRENT_RESULT'; 
  }>({
    isOpen: false,
    task: null,
    prompt: "",
    mode: 'ORIGINAL'
  });

  // Suggestion Modal State
  const [suggestionModal, setSuggestionModal] = useState<{
    isOpen: boolean;
    isLoading: boolean;
    sourceImageId: string | null;
    suggestions: MarketingSuggestion[];
    selectedIndices: Set<number>;
    mode: 'WITH_TEXT' | 'NO_TEXT';
  }>({
    isOpen: false,
    isLoading: false,
    sourceImageId: null,
    suggestions: [],
    selectedIndices: new Set(),
    mode: 'WITH_TEXT'
  });

  // Derived state
  const completedTasks = useMemo(() => 
    tasks.filter(t => t.result.status === GenerationStatus.COMPLETED), 
  [tasks]);

  const isAllSelected = completedTasks.length > 0 && selectedTaskIds.size === completedTasks.length;

  // Presets
  const SWAP_PROMPT = "请将原图中的产品替换为参考图中的产品，保持原图背景、光影和透视完全一致，融合自然。";
  const CUSTOM_PROMPT = "";
  const RUSSIAN_CTR_PROMPT = "请智能分析产品特性，在图片中添加显眼、高点击率的俄语营销文案（例如核心卖点、材质优势）。\n\n重要约束：\n1. 图片中出现的文字必须完全是【俄语】。\n2. 严禁出现任何【中文字符】。\n3. 排版需醒目专业，激发购买欲望。";
  const COPY_MODIFY_PROMPT = "请基于原图进行“洗稿”式重绘。要求：1. 保持产品的外观、形状和核心特征完全不变。2. 对背景、光影方向、色调氛围或次要装饰进行微调。3. 目标是生成一张视觉上与原图相似，但具有独特像素特征的新图片，以通过重复图片检测。";

  // Handlers
  const handleSourceUpload = async (files: File[]) => {
    if (files.length === 0) return;
    const newImages: ImageData[] = [];
    for (const file of files) {
      try {
        const base64 = await fileToBase64(file);
        newImages.push({
          id: generateId(),
          file,
          previewUrl: URL.createObjectURL(file),
          base64,
          mimeType: file.type
        });
      } catch (err) {
        console.error("Error reading source file:", err);
      }
    }
    setSourceImages(prev => [...prev, ...newImages]);
    setTasks([]); 
    setSelectedTaskIds(new Set());
    if (!prompt) setPrompt(SWAP_PROMPT);
  };

  const removeSourceImage = (id: string) => {
    setSourceImages(prev => prev.filter(img => img.id !== id));
    setTasks(prev => prev.filter(task => task.sourceImage.id !== id));
  };
  
  const clearSourceImages = () => {
    if (confirm("确定要清空所有原图吗？")) {
      setSourceImages([]);
      setTasks([]);
    }
  };

  const handleReferenceUpload = async (files: File[]) => {
    const newRefs: ImageData[] = [];
    for (const file of files) {
      try {
        const base64 = await fileToBase64(file);
        newRefs.push({
          id: generateId(),
          file,
          previewUrl: URL.createObjectURL(file),
          base64,
          mimeType: file.type
        });
      } catch (err) {
        console.error("Error reading reference file:", err);
      }
    }
    setReferenceImages(prev => [...prev, ...newRefs]);
    if (!prompt || prompt === CUSTOM_PROMPT) setPrompt(SWAP_PROMPT);
  };

  const removeReference = (id: string) => {
    setReferenceImages(prev => prev.filter(img => img.id !== id));
    setTasks(prev => prev.filter(task => task.referenceImage?.id !== id));
  };
  
  const clearReferenceImages = () => {
     if (confirm("确定要清空所有参考图吗？")) {
      setReferenceImages([]);
     }
  };

  // Suggestion Handlers
  const handleOpenSuggestions = async (e: React.MouseEvent, img: ImageData) => {
    e.stopPropagation();
    setSuggestionModal({
      isOpen: true,
      isLoading: true,
      sourceImageId: img.id,
      suggestions: [],
      selectedIndices: new Set(),
      mode: 'WITH_TEXT'
    });

    try {
      const suggestions = await generateMarketingSuggestions(apiKey, img.base64);
      setSuggestionModal(prev => ({
        ...prev,
        isLoading: false,
        suggestions: suggestions,
        selectedIndices: new Set(suggestions.map((_, i) => i)) // Select all by default
      }));
    } catch (error) {
      console.error(error);
      alert("获取建议失败，请重试");
      setSuggestionModal(prev => ({ ...prev, isOpen: false }));
    }
  };

  const handleToggleSuggestion = (index: number) => {
    setSuggestionModal(prev => {
      const newSet = new Set(prev.selectedIndices);
      if (newSet.has(index)) {
        newSet.delete(index);
      } else {
        newSet.add(index);
      }
      return { ...prev, selectedIndices: newSet };
    });
  };

  const handleGenerateFromSuggestions = async () => {
    const { sourceImageId, suggestions, selectedIndices, mode } = suggestionModal;
    const sourceImg = sourceImages.find(img => img.id === sourceImageId);
    if (!sourceImg || selectedIndices.size === 0) return;

    setSuggestionModal(prev => ({ ...prev, isOpen: false }));
    const indices = Array.from(selectedIndices).sort();
    let taskQueue: { task: SwapTask, prompt: string }[] = [];

    for (const idx of indices) {
      const s = suggestions[idx];
      
      let suggestionPrompt = "";
      if (mode === 'WITH_TEXT') {
        suggestionPrompt = `
          Task Goal: High-conversion e-commerce image for Russian market.
          Image Dimension: ${s.title}
          Visual Style & Instruction: ${s.visualGuide}
          TEXT REQUIREMENT: You MUST overlay the following Russian text on the image: "${s.russianCopy}".
          Ensure the text is legible, prominent, and professionally integrated into the scene.
          RESTRICTION: Absolutely NO Chinese characters.
        `;
      } else {
        suggestionPrompt = `
          Task Goal: High-conversion e-commerce image for Russian market (Clean Visuals).
          Image Dimension: ${s.title}
          Visual Style & Instruction: ${s.visualGuide}
          TEXT REQUIREMENT: **DO NOT add any text or labels to the image.** Focus entirely on expressing the feature through visual storytelling.
          RESTRICTION: Absolutely NO characters or text of any kind.
        `;
      }

      if (referenceImages.length > 0) {
        referenceImages.forEach(ref => {
          const t: SwapTask = {
            id: generateId(),
            sourceImage: sourceImg,
            referenceImage: ref,
            result: {
              id: generateId(),
              referenceImageId: ref.id,
              candidates: [],
              selectedCandidateIndex: 0,
              status: GenerationStatus.IDLE
            }
          };
          taskQueue.push({ task: t, prompt: suggestionPrompt });
        });
      } else {
        const t: SwapTask = {
          id: generateId(),
          sourceImage: sourceImg,
          referenceImage: null,
          result: {
            id: generateId(),
            candidates: [],
            selectedCandidateIndex: 0,
            status: GenerationStatus.IDLE
          }
        };
        taskQueue.push({ task: t, prompt: suggestionPrompt });
      }
    }
    
    const allNewTaskObjects = taskQueue.map(q => q.task);
    setTasks(prev => [...prev, ...allNewTaskObjects]);
    setIsProcessing(true);

    for (let i = 0; i < taskQueue.length; i++) {
       const item = taskQueue[i];
       await processTask(item.task, item.prompt, 1);
       if (i < taskQueue.length - 1) await new Promise(r => setTimeout(r, 2000));
    }
    setIsProcessing(false);
  };

  const startGeneration = async () => {
    if (sourceImages.length === 0) return;
    setSelectedTaskIds(new Set());
    let newTasks: SwapTask[] = [];

    for (const sourceImg of sourceImages) {
        if (referenceImages.length > 0) {
          const sourceTasks = referenceImages.map(ref => ({
            id: generateId(),
            sourceImage: sourceImg,
            referenceImage: ref,
            result: {
              id: generateId(),
              referenceImageId: ref.id,
              candidates: [],
              selectedCandidateIndex: 0,
              status: GenerationStatus.IDLE
            }
          }));
          newTasks = [...newTasks, ...sourceTasks];
        } else {
          newTasks.push({
            id: generateId(),
            sourceImage: sourceImg,
            referenceImage: null,
            result: {
              id: generateId(),
              candidates: [],
              selectedCandidateIndex: 0,
              status: GenerationStatus.IDLE
            }
          });
        }
    }

    setTasks(newTasks);
    setIsProcessing(true);
    for (let i = 0; i < newTasks.length; i++) {
       const task = newTasks[i];
       await processTask(task, prompt, 1);
       if (i < newTasks.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 3000));
       }
    }
    setIsProcessing(false);
  };

  const processTask = async (
    task: SwapTask, 
    taskPrompt: string, 
    count: number,
    options?: {
      overrideSourceBase64?: string;
      skipReference?: boolean;
    }
  ) => {
      if (!task.sourceImage && !options?.overrideSourceBase64) return;
      setTasks(prev => prev.map(t => 
        t.id === task.id
          ? { ...t, result: { ...t.result, status: GenerationStatus.GENERATING, error: undefined, textAnalysis: undefined } }
          : t
      ));

      try {
        let srcBase64 = task.sourceImage.base64;
        let srcMime = task.sourceImage.mimeType;
        if (options?.overrideSourceBase64) {
            srcBase64 = options.overrideSourceBase64;
            srcMime = "image/png";
        }
        let refBase64 = task.referenceImage ? task.referenceImage.base64 : null;
        let refMime = task.referenceImage ? task.referenceImage.mimeType : null;
        if (options?.skipReference) {
            refBase64 = null;
            refMime = null;
        }

        const generatedImages = await generateProductSwap(
          apiKey,
          srcBase64,
          srcMime,
          refBase64,
          refMime,
          taskPrompt,
          count
        );

        setTasks(prev => prev.map(t => 
          t.id === task.id
            ? { 
                ...t, 
                result: { 
                  ...t.result, 
                  status: GenerationStatus.COMPLETED, 
                  candidates: generatedImages,
                  selectedCandidateIndex: 0,
                  usedPrompt: taskPrompt
                } 
              }
            : t
        ));
      } catch (error: any) {
        setTasks(prev => prev.map(t => 
          t.id === task.id
            ? { ...t, result: { ...t.result, status: GenerationStatus.FAILED, error: error.message || "生成失败", usedPrompt: taskPrompt } }
            : t
        ));
      }
  };

  const openRegenModal = (task: SwapTask) => {
    setRegenModal({
      isOpen: true,
      task: task,
      prompt: task.result.usedPrompt || prompt,
      mode: 'ORIGINAL'
    });
  };

  const confirmRegeneration = async () => {
    if (!regenModal.task) return;
    let overrideSource = undefined;
    let skipRef = false;
    if (regenModal.mode === 'CURRENT_RESULT') {
        const currentImgUrl = regenModal.task.result.candidates[regenModal.task.result.selectedCandidateIndex];
        overrideSource = currentImgUrl.includes(',') ? currentImgUrl.split(',')[1] : currentImgUrl;
        skipRef = true;
    }
    const taskToRegen = regenModal.task;
    const specificPrompt = regenModal.prompt;
    setRegenModal({ ...regenModal, isOpen: false });
    await processTask(taskToRegen, specificPrompt, 3, {
        overrideSourceBase64: overrideSource,
        skipReference: skipRef
    });
  };

  const handleCheckText = async (task: SwapTask) => {
    const currentImage = task.result.candidates[task.result.selectedCandidateIndex];
    if (!currentImage) return;
    setTasks(prev => prev.map(t => 
      t.id === task.id
        ? { ...t, result: { ...t.result, textAnalysis: { status: 'ANALYZING' } } }
        : t
    ));
    try {
      const analysisResult = await analyzeImageText(apiKey, currentImage);
      setTasks(prev => prev.map(t => 
        t.id === task.id
          ? { ...t, result: { ...t.result, textAnalysis: { status: 'COMPLETED', result: analysisResult } } }
          : t
      ));
    } catch (error) {
       setTasks(prev => prev.map(t => 
        t.id === task.id
          ? { ...t, result: { ...t.result, textAnalysis: { status: 'FAILED' } } }
          : t
      ));
    }
  };

  const handleFixRussianText = async (task: SwapTask) => {
    const analysis = task.result.textAnalysis?.result;
    if (!analysis) return;
    const corrections = analysis
      .filter(item => !item.isCorrect && item.correction)
      .map(item => `将 "${item.original}" 更正为 "${item.correction}"`)
      .join("；");
    if (!corrections) return;
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, result: { ...t.result, textAnalysis: undefined } } : t));
    const fixPrompt = `这是一项修复任务。请保持原图所有视觉元素完全不变。仅针对图中的俄语文字进行修正：${corrections}。严禁出现中文字符。`;
    const currentImgUrl = task.result.candidates[task.result.selectedCandidateIndex];
    const sourceBase64 = currentImgUrl.includes(',') ? currentImgUrl.split(',')[1] : currentImgUrl;
    await processTask(task, fixPrompt, 1, { overrideSourceBase64: sourceBase64, skipReference: true });
  };

  const handleSelectCandidate = (taskId: string, index: number) => {
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, result: { ...t.result, selectedCandidateIndex: index, textAnalysis: undefined } } : t));
  };

  const handleToggleSelectAll = () => {
    if (isAllSelected) setSelectedTaskIds(new Set());
    else setSelectedTaskIds(new Set(completedTasks.map(t => t.result.id)));
  };

  const handleToggleSelection = (id: string) => {
    setSelectedTaskIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) newSet.delete(id);
      else newSet.add(id);
      return newSet;
    });
  };

  const handleBatchDownload = async () => {
    if (selectedTaskIds.size === 0) return;
    const zip = new JSZip();
    let count = 0;
    tasks.forEach(task => {
      if (selectedTaskIds.has(task.result.id) && task.result.candidates.length > 0) {
        const selectedImage = task.result.candidates[task.result.selectedCandidateIndex];
        const base64Data = selectedImage.split(',')[1];
        if (!base64Data) return;
        const filename = (task.referenceImage?.file.name || task.sourceImage.file.name || "result").replace(/\.[^/.]+$/, "") + ".png";
        zip.file(filename, base64Data, { base64: true });
        count++;
      }
    });
    if (count === 0) return;
    const content = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = `design-export-${new Date().getTime()}.zip`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 font-sans">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-gradient-to-br from-indigo-600 to-purple-600 p-2 rounded-lg shadow-md">
              <Wand2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-slate-800 to-slate-600">
                智绘换品 <span className="text-xs font-normal text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100 align-middle ml-1">Pro</span>
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <input
              type="password"
              placeholder="输入阿里云百炼 API Key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 w-64"
            />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">1</span>
                  场景原图
                </h2>
                {sourceImages.length > 0 && (
                  <button onClick={clearSourceImages} className="text-slate-400 hover:text-red-500">
                    <Eraser className="w-4 h-4" />
                  </button>
                )}
              </div>
              <ImageUploader label="" description="上传场景图" multiple={true} onFilesSelected={handleSourceUpload} className="mb-4" />
              {sourceImages.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {sourceImages.map((img) => (
                    <div key={img.id} className="relative group aspect-square rounded-lg overflow-hidden border border-slate-200">
                      <img src={img.previewUrl} className="w-full h-full object-cover" onClick={() => setZoomedImage(img.previewUrl)} referrerPolicy="no-referrer" />
                      <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100">
                        <button onClick={() => removeSourceImage(img.id)} className="p-1 bg-red-500 text-white rounded"><X className="w-3 h-3" /></button>
                      </div>
                      <div className="absolute bottom-0 left-0 right-0 p-1 opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 flex justify-center">
                        <button onClick={(e) => handleOpenSuggestions(e, img)} className="flex items-center gap-1 bg-indigo-600 text-white text-[9px] px-2 py-0.5 rounded shadow-sm">
                          <Lightbulb className="w-2.5 h-2.5" /> AI 建议
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-slate-800 text-white flex items-center justify-center text-xs font-bold">2</span>
                  参考产品
                </h2>
                {referenceImages.length > 0 && <button onClick={clearReferenceImages} className="text-slate-400 hover:text-red-500"><Eraser className="w-4 h-4" /></button>}
              </div>
              <ImageUploader label="" multiple={true} onFilesSelected={handleReferenceUpload} />
              {referenceImages.length > 0 && (
                <div className="grid grid-cols-4 gap-2 mt-4">
                  {referenceImages.map((img) => (
                    <div key={img.id} className="relative group aspect-square rounded-lg overflow-hidden border border-slate-200">
                      <img src={img.previewUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      <button onClick={() => removeReference(img.id)} className="absolute top-0 right-0 p-1 bg-black/50 text-white"><X className="w-3 h-3" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
               <h2 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-slate-800 text-white flex items-center justify-center text-xs font-bold">3</span>
                设计指令
              </h2>
              <div className="flex gap-2 mb-3 overflow-x-auto pb-1 scrollbar-hide">
                 <button onClick={() => setPrompt(SWAP_PROMPT)} className={`flex-1 min-w-[70px] py-2 px-1 rounded-lg text-[10px] font-medium border ${prompt === SWAP_PROMPT ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white'}`}>产品替换</button>
                 <button onClick={() => setPrompt(COPY_MODIFY_PROMPT)} className={`flex-1 min-w-[70px] py-2 px-1 rounded-lg text-[10px] font-medium border ${prompt === COPY_MODIFY_PROMPT ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white'}`}>抄图改图</button>
                 <button onClick={() => setPrompt(RUSSIAN_CTR_PROMPT)} className={`flex-1 min-w-[70px] py-2 px-1 rounded-lg text-[10px] font-medium border ${prompt === RUSSIAN_CTR_PROMPT ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white'}`}>俄语CTR</button>
              </div>
              <textarea className="w-full p-3 border border-slate-300 rounded-lg text-sm h-28 mb-4 outline-none" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="输入要求..." />
              <Button className="w-full py-3 font-semibold" onClick={startGeneration} disabled={sourceImages.length === 0 || isProcessing} isLoading={isProcessing}>开始生成</Button>
            </div>
          </div>

          <div className="lg:col-span-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-slate-800">设计成果</h2>
              {completedTasks.length > 0 && (
                <div className="flex gap-2">
                  <div className="flex items-center gap-2 mr-4 cursor-pointer" onClick={handleToggleSelectAll}>
                    {isAllSelected ? <CheckSquare className="w-5 h-5 text-indigo-600" /> : <Square className="w-5 h-5 text-slate-300" />}
                    <span className="text-xs">全选</span>
                  </div>
                  <Button variant="primary" onClick={handleBatchDownload} disabled={selectedTaskIds.size === 0} className="text-xs h-8 px-4">批量下载</Button>
                </div>
              )}
            </div>

            {tasks.length === 0 ? (
              <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl h-80 flex flex-col items-center justify-center text-slate-400">
                <ImageIcon className="w-12 h-12 mb-4 opacity-20" />
                <p>等待任务开始</p>
              </div>
            ) : (
              <div className="space-y-6">
                {tasks.map((task) => (
                  <div key={task.id} className={`bg-white rounded-2xl shadow-sm border overflow-hidden ${selectedTaskIds.has(task.result.id) ? 'border-indigo-400' : 'border-slate-200'}`}>
                    <div className="grid md:grid-cols-12">
                      <div className="md:col-span-4 bg-slate-50 p-4 border-r border-slate-100 flex flex-col gap-2 relative">
                        {task.result.status === GenerationStatus.COMPLETED && (
                          <div className="absolute top-2 left-2 z-10" onClick={() => handleToggleSelection(task.result.id)}>
                            {selectedTaskIds.has(task.result.id) ? <CheckSquare className="w-5 h-5 text-indigo-600" /> : <Square className="w-5 h-5 text-slate-300" />}
                          </div>
                        )}
                        <div className="flex justify-center gap-2">
                           <img src={task.sourceImage.previewUrl} className="w-14 h-14 object-cover rounded border" referrerPolicy="no-referrer" />
                           {task.referenceImage && <img src={task.referenceImage.previewUrl} className="w-14 h-14 object-cover rounded border" referrerPolicy="no-referrer" />}
                        </div>
                        <div className="text-[10px] text-slate-500 text-center truncate">{task.referenceImage?.file.name || "Scene Edit"}</div>
                      </div>
                      <div className="md:col-span-8 p-4 min-h-[300px] flex flex-col relative">
                        {task.result.status === GenerationStatus.IDLE && (
                          <div className="flex flex-col items-center justify-center h-full text-slate-400 p-4 text-center">
                            <Loader2 className="w-8 h-8 mb-2 animate-spin" />
                            <p>等待生成...</p>
                          </div>
                        )}
                        {task.result.status === GenerationStatus.GENERATING && <div className="absolute inset-0 bg-white/80 z-10 flex flex-col items-center justify-center text-indigo-600"><Loader2 className="animate-spin mb-2" /><span>设计中...</span></div>}
                        {task.result.status === GenerationStatus.FAILED && (
                          <div className="flex flex-col items-center justify-center h-full text-red-500 p-4 text-center">
                            <AlertTriangle className="w-8 h-8 mb-2" />
                            <p className="font-bold">生成失败</p>
                            <p className="text-sm mt-1">{task.result.error || "未知错误"}</p>
                            <Button className="mt-4" onClick={() => processTask(task, task.result.usedPrompt || prompt, 1)}>
                              <RefreshCw className="w-4 h-4 mr-2" /> 重新尝试
                            </Button>
                          </div>
                        )}
                        {task.result.status === GenerationStatus.COMPLETED && (
                          <div className="flex flex-col h-full">
                             <div className="flex-1 bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                                <img src={task.result.candidates[task.result.selectedCandidateIndex]} className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                                {task.result.textAnalysis && (
                                  <div className="absolute bottom-2 left-2 right-2 bg-white/95 p-3 rounded-lg border shadow-xl z-20 max-h-40 overflow-y-auto text-xs">
                                     <div className="flex justify-between mb-2 font-bold"><span>俄语分析报告</span><X className="w-3 h-3 cursor-pointer" onClick={() => setTasks(prev => prev.map(t => t.id === task.id ? {...t, result: {...t.result, textAnalysis: undefined}} : t))} /></div>
                                     {task.result.textAnalysis.status === 'ANALYZING' ? <p>正在分析...</p> : (
                                       <div className="space-y-2">
                                         {task.result.textAnalysis.result?.map((item, i) => (
                                           <div key={i} className={`p-1.5 rounded border ${item.isCorrect ? 'bg-emerald-50' : 'bg-red-50'}`}>
                                              <div className="font-bold">{item.original}</div>
                                              {!item.isCorrect && <div className="text-red-600">修正：{item.correction}</div>}
                                              <div className="opacity-70">{item.explanation}</div>
                                           </div>
                                         ))}
                                         {task.result.textAnalysis.result?.some(i => !i.isCorrect) && <Button className="w-full h-7 text-[10px]" onClick={() => handleFixRussianText(task)}>一键修复</Button>}
                                       </div>
                                     )}
                                  </div>
                                )}
                             </div>
                             <div className="mt-4 flex justify-between items-center">
                                <div className="flex gap-1">
                                   {task.result.candidates.map((c, i) => (
                                     <img key={i} src={c} className={`w-10 h-10 object-cover rounded cursor-pointer border-2 ${task.result.selectedCandidateIndex === i ? 'border-indigo-600' : 'border-transparent'}`} onClick={() => handleSelectCandidate(task.id, i)} referrerPolicy="no-referrer" />
                                   ))}
                                </div>
                                <div className="flex gap-2">
                                   <button onClick={() => handleCheckText(task)} className="p-2 text-slate-500 hover:text-indigo-600"><Languages className="w-4 h-4" /></button>
                                   <button onClick={() => openRegenModal(task)} className="p-2 text-slate-500 hover:text-indigo-600"><Sparkles className="w-4 h-4" /></button>
                                   <a href={task.result.candidates[task.result.selectedCandidateIndex]} download="result.png" className="p-2 bg-indigo-600 text-white rounded"><Download className="w-4 h-4" /></a>
                                </div>
                             </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Suggestion Modal Updated with Mode Toggle and Expert Categories */}
      {suggestionModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Lightbulb className="w-5 h-5 text-indigo-600" />
                俄语电商视觉专家 (Ozon/Wildberries)
              </h3>
              <button onClick={() => setSuggestionModal({ ...suggestionModal, isOpen: false })} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>

            {!suggestionModal.isLoading && (
              <div className="px-6 py-4 border-b border-slate-100 bg-indigo-50/30 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <span className="text-xs font-bold text-slate-600">生成模式：</span>
                  <div className="inline-flex p-1 bg-white border border-slate-200 rounded-full shadow-sm">
                    <button 
                      onClick={() => setSuggestionModal(prev => ({ ...prev, mode: 'WITH_TEXT' }))}
                      className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                        suggestionModal.mode === 'WITH_TEXT' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <Type className="w-3.5 h-3.5" /> 营销文字版
                    </button>
                    <button 
                      onClick={() => setSuggestionModal(prev => ({ ...prev, mode: 'NO_TEXT' }))}
                      className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                        suggestionModal.mode === 'NO_TEXT' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <ImageLucide className="w-3.5 h-3.5" /> 纯净场景版
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-[10px] text-slate-400">
                  <span className="bg-white px-2 py-1 rounded border border-slate-100">AI 已智能规划 {suggestionModal.suggestions.length} 种视觉维度</span>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/30">
              {suggestionModal.isLoading ? (
                <div className="flex flex-col items-center justify-center py-20">
                  <div className="relative mb-6">
                    <div className="absolute inset-0 bg-indigo-100 rounded-full animate-ping opacity-25"></div>
                    <Loader2 className="w-12 h-12 text-indigo-600 animate-spin relative z-10" />
                  </div>
                  <p className="text-slate-700 font-bold text-lg mb-2">正在深度剖析产品潜力...</p>
                  <p className="text-slate-500 text-sm max-w-sm text-center">专家正在从细节、应用、尺寸、功能及情感五个维度为您量身打造俄语市场爆款方案</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {suggestionModal.suggestions.map((suggestion, idx) => {
                    const isSelected = suggestionModal.selectedIndices.has(idx);
                    return (
                      <div 
                        key={idx} 
                        onClick={() => handleToggleSuggestion(idx)}
                        className={`relative rounded-2xl border-2 p-5 cursor-pointer flex flex-col h-full transition-all group ${isSelected ? 'border-indigo-500 bg-white ring-4 ring-indigo-50 shadow-xl' : 'border-white bg-white/70 hover:bg-white hover:shadow-md'}`}
                      >
                        <div className={`absolute top-4 right-4 w-6 h-6 rounded-full border flex items-center justify-center transition-all ${isSelected ? 'bg-indigo-600 border-indigo-600 scale-110' : 'bg-white border-slate-300'}`}>
                          {isSelected && <CheckCircle className="w-4 h-4 text-white" />}
                        </div>
                        
                        <div className="flex items-center gap-2 mb-3">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600 font-bold text-sm">
                            {idx + 1}
                          </div>
                          <span className="text-[11px] font-bold text-indigo-500 tracking-wider uppercase">{suggestion.title}</span>
                        </div>

                        <div className="mb-3">
                          <p className="text-xs font-semibold text-slate-400 mb-1">策略解析</p>
                          <div className="text-[11px] text-slate-600 leading-relaxed">{suggestion.reasoning}</div>
                        </div>
                        
                        {suggestionModal.mode === 'WITH_TEXT' && (
                          <div className="mb-4">
                            <p className="text-xs font-semibold text-slate-400 mb-1">核心标语</p>
                            <div className="p-2.5 bg-slate-900 text-white rounded-xl text-center font-bold text-xs tracking-tight">
                              {suggestion.russianCopy}
                            </div>
                          </div>
                        )}

                        <div className="flex-1 mt-auto pt-4 border-t border-slate-100">
                          <p className="text-xs font-semibold text-slate-400 mb-1">AI 绘图指令</p>
                          <div className="text-[10px] text-slate-500 leading-relaxed italic bg-slate-50 p-2 rounded-lg line-clamp-4 group-hover:line-clamp-none transition-all">
                            {suggestion.visualGuide}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!suggestionModal.isLoading && (
              <div className="p-5 bg-white border-t border-slate-100 flex justify-between items-center px-8">
                <div className="flex items-center gap-4">
                  <div className="flex -space-x-2">
                    {Array.from(suggestionModal.selectedIndices).map((_, i) => (
                      <div key={i} className="w-6 h-6 rounded-full bg-indigo-500 border-2 border-white flex items-center justify-center text-[8px] text-white font-bold">
                        {i + 1}
                      </div>
                    ))}
                  </div>
                  <span className="text-sm font-medium text-slate-600">
                    已准备好生成 <span className="text-indigo-600 font-bold">{suggestionModal.selectedIndices.size}</span> 个视觉维度的图片
                  </span>
                </div>
                <div className="flex gap-4">
                  <Button variant="secondary" className="px-6 h-10 text-sm" onClick={() => setSuggestionModal({ ...suggestionModal, isOpen: false })}>返回修改</Button>
                  <Button variant="primary" className="px-10 h-10 text-sm font-bold shadow-xl shadow-indigo-100" onClick={handleGenerateFromSuggestions} disabled={suggestionModal.selectedIndices.size === 0}>
                    <Wand2 className="w-4 h-4 mr-2" /> 立即生成选中方案
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Regen Modal */}
      {regenModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                优化重绘 (3张变体)
              </h3>
              <button onClick={() => setRegenModal({...regenModal, isOpen: false})} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 mb-4">
                 <button onClick={() => setRegenModal({ ...regenModal, mode: 'ORIGINAL' })} className={`p-3 rounded-xl border flex flex-col items-center gap-2 transition-all ${regenModal.mode === 'ORIGINAL' ? 'bg-indigo-50 border-indigo-500 text-indigo-700 ring-1 ring-indigo-500' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                   <History className="w-5 h-5" />
                   <div className="text-[10px] font-bold">重绘原图</div>
                 </button>
                 <button onClick={() => setRegenModal({ ...regenModal, mode: 'CURRENT_RESULT' })} className={`p-3 rounded-xl border flex flex-col items-center gap-2 transition-all ${regenModal.mode === 'CURRENT_RESULT' ? 'bg-indigo-50 border-indigo-500 text-indigo-700 ring-1 ring-indigo-500' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                   <ImagePlus className="w-5 h-5" />
                   <div className="text-[10px] font-bold">基于当前图精修</div>
                 </button>
              </div>
              <textarea className="w-full h-32 p-3 text-sm border border-slate-300 rounded-xl outline-none resize-none font-mono" value={regenModal.prompt} onChange={(e) => setRegenModal({...regenModal, prompt: e.target.value})} placeholder="修改指令..." />
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3"><Button variant="secondary" onClick={() => setRegenModal({...regenModal, isOpen: false})}>取消</Button><Button variant="primary" onClick={confirmRegeneration}><RefreshCw className="w-4 h-4 mr-1.5" />开始生成</Button></div>
          </div>
        </div>
      )}

      {zoomedImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-4" onClick={() => setZoomedImage(null)}>
          <button className="absolute top-4 right-4 text-white/70"><X className="w-8 h-8" /></button>
          <img src={zoomedImage} className="max-w-full max-h-full object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} referrerPolicy="no-referrer" />
        </div>
      )}
    </div>
  );
};

export default App;
