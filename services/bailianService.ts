// Helper for delay
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const isQuotaError = (error: any): boolean => {
  const errMsg = (error.message || error.toString()).toLowerCase();
  return errMsg.includes('429') || errMsg.includes('quota') || errMsg.includes('503') || errMsg.includes('overloaded');
};

/**
 * Generates image(s) based on source and optional reference.
 */
export const generateProductSwap = async (
  apiKey: string,
  sourceImageBase64: string,
  sourceMimeType: string,
  referenceImageBase64: string | null,
  referenceMimeType: string | null,
  customPrompt: string,
  count: number = 1
): Promise<string[]> => {
  if (!apiKey) throw new Error("请输入阿里云百炼 API Key");

  // Step 1: Use qwen-vl-max to generate a highly detailed prompt
  const visionPrompt = `
    Instructions:
    1. Analyze the first image provided (Source Context). Identify the main product, the background, lighting, and perspective.
    ${referenceImageBase64 ? '2. Analyze the second image provided (Reference Product).' : ''}
    3. Create a highly detailed text-to-image prompt in Chinese.
    ${referenceImageBase64 ? '4. The prompt MUST describe a scene where the Reference Product replaces the main product in the Source Context, keeping the original background, lighting, and perspective exactly as they are.' : '4. The prompt MUST describe a new e-commerce image featuring this EXACT product, modifying the scene according to the user request.'}
    5. User Request: "${customPrompt}"
    6. Output ONLY the Chinese prompt, no other text. Keep it under 300 characters.
  `;

  const messagesContent: any[] = [
    { type: "text", text: visionPrompt },
    { type: "image_url", image_url: { url: `data:${sourceMimeType};base64,${sourceImageBase64}` } }
  ];

  if (referenceImageBase64 && referenceMimeType) {
    messagesContent.push({ type: "image_url", image_url: { url: `data:${referenceMimeType};base64,${referenceImageBase64}` } });
  }

  let textPrompt = "";
  try {
    const visionResponse = await fetch('/api/dashscope/compatible-mode/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'qwen-vl-max',
        messages: [{ role: "user", content: messagesContent }]
      })
    });

    if (!visionResponse.ok) {
      const errorData = await visionResponse.json();
      throw new Error(errorData.error?.message || "Vision API failed");
    }

    const visionData = await visionResponse.json();
    textPrompt = visionData.choices[0].message.content.trim();
  } catch (error: any) {
    console.error("Qwen-VL Error:", error);
    throw new Error("分析图片失败，请检查API Key或网络连接。");
  }

  // Step 2: Use wanx-v1 to generate the image
  const results: string[] = [];
  const maxRetries = 3;

  for (let i = 0; i < count; i++) {
    let retryCount = 0;
    let currentDelay = 2000;
    let success = false;

    while (!success && retryCount < maxRetries) {
      try {
        const requestInput: any = {
          prompt: textPrompt
        };

        // Inject reference image or source image into standard wanx-v1 to guide content
        // This addresses the issue of the generated item not matching the reference product.
        if (referenceImageBase64 && referenceMimeType) {
          requestInput.ref_img = `data:${referenceMimeType};base64,${referenceImageBase64}`;
        } else if (sourceImageBase64 && sourceMimeType) {
          requestInput.ref_img = `data:${sourceMimeType};base64,${sourceImageBase64}`;
        }

        const imageResponse = await fetch('/api/dashscope/api/v1/services/aigc/text2image/image-synthesis', {
          method: 'POST',
          headers: {
            'X-DashScope-Async': 'enable',
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'wanx-v1',
            input: requestInput,
            parameters: {
              size: '1024*1024',
              n: 1
            }
          })
        });

        if (!imageResponse.ok) {
          const errorText = await imageResponse.text();
          console.error("Wanx API Error Response:", errorText);
          let errorMessage = "Image Generation API failed";
          try {
            const errorData = JSON.parse(errorText);
            errorMessage = errorData.message || errorData.code || errorText;
          } catch (e) {}
          throw new Error(errorMessage);
        }

        const taskData = await imageResponse.json();
        const taskId = taskData.output?.task_id;

        if (!taskId) {
          throw new Error("未能获取任务ID");
        }

        // Poll for completion
        let taskStatus = 'PENDING';
        let resultUrl = '';
        while (taskStatus === 'PENDING' || taskStatus === 'RUNNING') {
          await delay(3000);
          const pollResponse = await fetch(`/api/dashscope/api/v1/tasks/${taskId}`, {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${apiKey}`
            }
          });
          
          if (!pollResponse.ok) {
            throw new Error("查询任务状态失败");
          }
          
          const pollData = await pollResponse.json();
          taskStatus = pollData.output?.task_status;
          
          if (taskStatus === 'SUCCEEDED') {
            resultUrl = pollData.output?.results?.[0]?.url;
            break;
          } else if (taskStatus === 'FAILED') {
            throw new Error(`图片生成任务失败: ${pollData.output?.message || pollData.output?.code || '未知错误'}`);
          }
        }

        if (resultUrl) {
          results.push(resultUrl);
          success = true;
        } else {
          throw new Error("未能获取到图片URL");
        }
      } catch (error: any) {
        if (isQuotaError(error) && retryCount < maxRetries - 1) {
          console.warn(`Attempt ${i+1}/${count} (Retry ${retryCount+1}): API Quota hit. Retrying in ${currentDelay}ms...`);
          await delay(currentDelay);
          retryCount++;
          currentDelay = Math.min(currentDelay * 2, 10000);
          continue;
        }

        console.error("Wanx API Error:", error);
        if (results.length === 0 && i === count - 1) {
           throw new Error(isQuotaError(error) ? "生成失败：API配额超限，请稍后重试。" : `生成失败: ${error.message}`);
        }
        break; 
      }
    }
  }

  if (results.length === 0) {
    throw new Error("未能生成任何图片，请重试。");
  }

  return results;
};

/**
 * Analyzes the text in an image for Russian spelling/grammar errors.
 */
export const analyzeImageText = async (apiKey: string, imageBase64: string): Promise<any> => {
  if (!apiKey) throw new Error("请输入阿里云百炼 API Key");
  
  const prompt = `
    Task: Extract and Analyze Russian Text (Cyrillic).
    
    1. Identify ALL discrete text elements in the image that are in Russian.
    2. For EACH text element, determine if it is spelled correctly and grammatically natural for a native Russian speaker.
    3. Output the result STRICTLY as a JSON array of objects. Do not wrap in markdown code blocks.
    
    IMPORTANT: The "explanation" and "correction" fields MUST be in CHINESE (Simplified).
    JSON Structure per item:
    [
      {
        "original": "The text exactly as found in the image",
        "isCorrect": true,
        "correction": "Corrected version (if incorrect) in Russian",
        "explanation": "Explanation in Chinese"
      }
    ]
    If no Russian text is found, return an empty JSON array: [].
  `;

  let retryCount = 0;
  const maxRetries = 3;
  let currentDelay = 2000;

  while (retryCount <= maxRetries) {
    try {
      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      
      const response = await fetch('/api/dashscope/compatible-mode/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'qwen-vl-max',
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:image/png;base64,${cleanBase64}` } }
              ]
            }
          ]
        })
      });

      if (!response.ok) {
        throw new Error("Vision API failed");
      }

      const data = await response.json();
      const text = data.choices[0].message.content.trim() || "[]";
      
      try {
        return JSON.parse(text);
      } catch (e) {
        const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
        return JSON.parse(cleanText);
      }
    } catch (error: any) {
      if (isQuotaError(error) && retryCount < maxRetries) {
        await delay(currentDelay);
        retryCount++;
        currentDelay = Math.min(currentDelay * 2, 10000);
        continue;
      }
      throw new Error("文本分析失败");
    }
  }
};

/**
 * Generates marketing suggestions for Russian market based on the image.
 */
export const generateMarketingSuggestions = async (apiKey: string, imageBase64: string): Promise<any> => {
  if (!apiKey) throw new Error("请输入阿里云百炼 API Key");
  
  const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

  const prompt = `
    Role: You are a Visual Marketing Expert with 10 years of experience in Russian E-commerce (Ozon/Wildberries).

    Task: Based on the uploaded product image, generate a comprehensive visual content strategy with multiple image suggestions.

    Step 1: Visual Identity
    - Analyze the product audience and establish a **UNIFIED** visual style (e.g., Luxury, Eco-friendly, Tech-minimalism).
    - Determine a consistent color palette, lighting layout, and background setting. All subsequent image prompts MUST follow this style.

    Step 2: Expert Multi-Dimension Analysis
    For this specific product, you MUST analyze and create suggestions based on the following dimensions:
    1. **Multi-angle details (产品多角度细节图)**: Focus on texture, stitching, or fine details.
    2. **Scene application (场景应用图)**: Show the product being used in a real Russian lifestyle setting.
    3. **Size reference (尺寸参照图)**: Visually represent the product scale compared to familiar objects.
    4. **Functional/Exploded view (功能/拆解图)**: Showcase internal components, materials, or specific utility.
    5. **Emotional/Buyer-show style (情感/买家秀风格图)**: A more "natural", less polished (but still high-quality) shot that builds trust.

    Step 3: Generate Image Generation Prompts (JSON Output)
    - Output a JSON Array of objects.
    - **Quantity**: You MUST generate **at least 3** suggestions. You can generate more (up to 6) if the product complexity warrants it. Decide the optimal number of images to complete a high-quality product detail page.
    
    JSON Structure per object:
    [
      {
        "title": "Chinese Category Name (e.g. 场景应用图)",
        "russianCopy": "Short, punchy Russian Marketing Slogan (Cyrillic only)",
        "visualGuide": "STRICTLY IN ENGLISH. A detailed image generation prompt. It MUST maintain the UNIFIED identity from Step 1 while focusing on the specific dimension (e.g., Close-up for details).",
        "reasoning": "Brief marketing logic in Chinese"
      }
    ]
  `;

  try {
    const response = await fetch('/api/dashscope/compatible-mode/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'qwen-vl-max',
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:image/png;base64,${cleanBase64}` } }
            ]
          }
        ]
      })
    });

    if (!response.ok) {
      throw new Error("Vision API failed");
    }

    const data = await response.json();
    const text = data.choices[0].message.content.trim() || "[]";
    
    try {
      return JSON.parse(text);
    } catch (e) {
      const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
      return JSON.parse(cleanText);
    }
  } catch (error) {
    console.error("Marketing suggestion failed:", error);
    throw new Error("无法获取作图建议，请稍后重试");
  }
};
