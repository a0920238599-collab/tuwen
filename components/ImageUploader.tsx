import React, { useCallback, useState } from 'react';
import { Upload, Link as LinkIcon, AlertCircle, Info } from 'lucide-react';
import { urlToFile } from '../services/utils';
import { Button } from './Button';

interface ImageUploaderProps {
  label: string;
  description?: string;
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  accept?: string;
  className?: string;
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  label,
  description,
  multiple = false,
  onFilesSelected,
  accept = "image/png, image/jpeg, image/webp",
  className = ""
}) => {
  const [activeTab, setActiveTab] = useState<'file' | 'url'>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [isLoadingUrl, setIsLoadingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const fileList = Array.from(e.dataTransfer.files);
      onFilesSelected(fileList);
    }
  }, [onFilesSelected]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const fileList = Array.from(e.target.files);
      onFilesSelected(fileList);
      e.target.value = '';
    }
  }, [onFilesSelected]);

  const handleUrlSubmit = async () => {
    if (!urlInput.trim()) return;
    
    setIsLoadingUrl(true);
    setUrlError(null);
    
    // Split by newline to process each line
    const lines = urlInput.split(/\n+/).map(line => line.trim()).filter(line => line);

    if (lines.length === 0) return;

    // Validate single file mode if multiple lines provided
    if (!multiple && lines.length > 1) {
      setUrlError("当前只允许上传一张图片，请只输入一行内容。");
      setIsLoadingUrl(false);
      return;
    }

    try {
      const successFiles: File[] = [];
      const errors: string[] = [];

      await Promise.all(lines.map(async (line) => {
        try {
          // Logic to parse "Name Link" format
          // We look for the http/https part to identify the URL
          const parts = line.split(/\s+/); // Split by whitespace (space, tab, etc.)
          
          let url = '';
          let name = '';

          const urlIndex = parts.findIndex(p => p.startsWith('http://') || p.startsWith('https://'));
          
          if (urlIndex !== -1) {
            url = parts[urlIndex];
            // Join everything before the URL as the name
            name = parts.slice(0, urlIndex).join(' ');
            // If name is empty (URL is first), try to use parts after, or fallback to auto-detect
            if (!name && parts.length > 1) {
               // This case handles "URL Name" order if ever needed, but user specified "Name URL"
               // strictly adhering to "First column Name, Second column Link"
               // If user pasted just URL, name is empty
            }
          } else {
             // Treat entire line as URL if no protocol found (though strict check above requires http)
             // or skip if invalid
             if (line.startsWith('http')) {
               url = line;
             } else {
               throw new Error("Invalid URL format");
             }
          }

          if (!url) throw new Error("No URL found in line");

          // If no name provided in column 1, fallback to filename from URL or random
          if (!name) {
            name = url.split('/').pop()?.split('?')[0] || `imported-${Math.random().toString(36).substr(2, 5)}.png`;
          }

          // Ensure name has an extension if it doesn't have one, purely for File object metadata
          // The download logic will force .png later, but good to keep it clean.
          // However, we want to preserve the "Name" exactly as the identifier.
          
          const file = await urlToFile(url, name);
          successFiles.push(file);
        } catch (err) {
          console.error(err);
          errors.push(line);
        }
      }));

      if (successFiles.length > 0) {
        onFilesSelected(successFiles);
        setUrlInput(''); // Clear input on success
      }

      if (errors.length > 0) {
        setUrlError(`成功 ${successFiles.length} 张，失败 ${errors.length} 张。失败行可能格式错误或存在跨域限制。`);
      } else if (successFiles.length === 0) {
        setUrlError("所有内容导入失败，请检查格式：第一列名称，第二列链接。");
      }
    } catch (err: any) {
      setUrlError(err.message || "无法加载图片");
    } finally {
      setIsLoadingUrl(false);
    }
  };

  return (
    <div className={`w-full ${className}`}>
      <div className="flex justify-between items-center mb-2">
        <label className="block text-sm font-medium text-gray-700">
          {label}
        </label>
        <div className="flex bg-gray-100 rounded-lg p-1">
          <button
            onClick={() => setActiveTab('file')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
              activeTab === 'file' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            本地上传
          </button>
          <button
            onClick={() => setActiveTab('url')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
              activeTab === 'url' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            表格导入
          </button>
        </div>
      </div>

      {activeTab === 'file' ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`
            relative border-2 border-dashed rounded-xl p-8 transition-colors duration-200 ease-in-out cursor-pointer
            flex flex-col items-center justify-center text-center group
            ${isDragging 
              ? 'border-indigo-500 bg-indigo-50' 
              : 'border-gray-300 hover:border-indigo-400 hover:bg-gray-50'
            }
          `}
        >
          <input
            type="file"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            multiple={multiple}
            accept={accept}
            onChange={handleFileInput}
          />
          <div className="bg-white p-3 rounded-full shadow-sm mb-4 group-hover:scale-110 transition-transform">
            <Upload className={`w-6 h-6 ${isDragging ? 'text-indigo-600' : 'text-gray-400'}`} />
          </div>
          <p className="text-sm font-medium text-gray-900">
            点击或拖拽上传
          </p>
          {description && (
            <p className="text-xs text-gray-500 mt-1">
              {description}
            </p>
          )}
        </div>
      ) : (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-6">
          <div className="flex flex-col gap-2 mb-2">
            <textarea 
              placeholder={multiple ? "支持直接粘贴Excel两列数据：\n产品名称A  https://example.com/a.jpg\n产品名称B  https://example.com/b.jpg" : "输入链接..."}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="w-full p-3 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none h-32 resize-none font-mono"
            />
            <div className="flex justify-end">
              <Button 
                variant="secondary" 
                onClick={handleUrlSubmit} 
                isLoading={isLoadingUrl}
                disabled={!urlInput.trim()}
                className="whitespace-nowrap"
              >
                <LinkIcon className="w-4 h-4 mr-1" /> {multiple ? "批量添加" : "添加图片"}
              </Button>
            </div>
          </div>
          {urlError && (
             <div className="flex items-start gap-2 text-xs text-red-600 bg-red-50 p-2 rounded-lg mb-2">
               <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
               <span className="break-all">{urlError}</span>
             </div>
          )}
          
          <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 text-xs text-blue-800 space-y-2">
            <div className="font-semibold flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              <span>数据格式说明：</span>
            </div>
            <ul className="list-disc list-inside space-y-1 pl-1 text-blue-700/90 leading-relaxed">
              <li><span className="font-medium">格式：</span>[图片名称] [空格/Tab] [图片链接]</li>
              <li><span className="font-medium">批量：</span>每行一条数据，支持从 Excel 直接复制粘贴。</li>
              <li><span className="font-medium">示例：</span><br/><code className="bg-blue-100 px-1 rounded">SKU_001 https://mysite.com/img1.jpg</code></li>
              <li><span className="font-medium">注意：</span>下载时将自动使用第一列的名称命名文件。</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};