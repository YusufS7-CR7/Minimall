import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { Product, ProductSize, StockStatus } from "@/data/types";
import { useCategories } from "@/context/CategoriesContext";
import { useProducts } from "@/context/ProductsContext";
import { useApp } from "@/context/AppContext";
import { useCurrency } from "@/context/CurrencyContext";
import { ADMIN_TRANSLATIONS } from "@/data/adminTranslations";
import { slugify } from "@/data/products";
import { translateText } from "@/utils/googleTranslate";
import { matchBrandFuzzy } from "@/utils/brandSearch";
import CustomSelect from "@/components/ui/CustomSelect";
import CustomMultiSelect from "@/components/ui/CustomMultiSelect";
import { uploadMediaFile } from "@/lib/storage";
import { formatNumberWithSpaces, parseFormattedNumber } from "@/utils/formatPrice";
import { parseSizeNames } from "@/utils/sizeUtils";

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  productToEdit?: Product | null;
  onSuccess: (savedProduct: Product) => void;
}


export default function ProductFormModal({
  isOpen,
  onClose,
  productToEdit,
  onSuccess,
}: ProductFormModalProps) {
  const { lang } = useApp();
  const t = ADMIN_TRANSLATIONS[lang].productForm;
  const { products, addProduct, updateProduct, brands, addBrand, renameBrand, deleteBrand } = useProducts();
  const { categories } = useCategories();
  const { usdRate } = useCurrency();

  const [activeTab, setActiveTab] = useState<"general" | "media" | "specs" | "seo">("general");

  // Form State
  const [name, setName] = useState("");
  const [nameUz, setNameUz] = useState("");
  const [brand, setBrand] = useState("Makita");
  const [customBrand, setCustomBrand] = useState("");
  const [brandDropdownOpen, setBrandDropdownOpen] = useState(false);
  const [brandSearchQuery, setBrandSearchQuery] = useState("");
  const [newBrandInput, setNewBrandInput] = useState("");
  const [showAddBrandInline, setShowAddBrandInline] = useState(false);
  const [brandSuccessMsg, setBrandSuccessMsg] = useState("");
  const [brandErrorMsg, setBrandErrorMsg] = useState("");
  const [editingBrand, setEditingBrand] = useState<string | null>(null);
  const [editingBrandValue, setEditingBrandValue] = useState("");
  const [brandActionLoading, setBrandActionLoading] = useState(false);
  const brandDropdownRef = useRef<HTMLDivElement>(null);

  // Click outside to close brand dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (brandDropdownRef.current && !brandDropdownRef.current.contains(event.target as Node)) {
        setBrandDropdownOpen(false);
        setEditingBrand(null);
        setEditingBrandValue("");
        setBrandErrorMsg("");
      }
    }
    if (brandDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [brandDropdownOpen]);

  // Matching brands using typo-tolerant fuzzy matching
  const matchingBrands = useMemo(() => {
    if (!brandSearchQuery.trim()) return brands;
    return brands.filter((b) => matchBrandFuzzy(b, brandSearchQuery));
  }, [brands, brandSearchQuery]);

  // Handle adding a new brand and syncing across entire website
  const handleCreateNewBrand = (brandName: string) => {
    const trimmed = brandName.trim();
    if (!trimmed) return;
    addBrand(trimmed);
    setBrand(trimmed);
    setBrandSearchQuery("");
    setNewBrandInput("");
    setShowAddBrandInline(false);
    setBrandDropdownOpen(false);
    setBrandSuccessMsg(
      lang === "uz"
        ? `«${trimmed}» brendi saqlandi va butun sayt bilan sinxronlandi!`
        : `Бренд «${trimmed}» сохранен и синхронизирован со всем сайтом!`
    );
    setTimeout(() => setBrandSuccessMsg(""), 3500);
  };

  const handleSaveEditedBrand = async (oldName: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === "Без бренда") return;
    if (trimmed === oldName) {
      setEditingBrand(null);
      setEditingBrandValue("");
      return;
    }

    setBrandActionLoading(true);
    setBrandErrorMsg("");
    try {
      await renameBrand(oldName, trimmed);
      if (brand === oldName) {
        setBrand(trimmed);
      }
      setEditingBrand(null);
      setEditingBrandValue("");
      setBrandSuccessMsg(
        lang === "uz"
          ? `«${oldName}» brendi «${trimmed}» ga o'zgartirildi!`
          : `Бренд «${oldName}» переименован в «${trimmed}»!`
      );
      setTimeout(() => setBrandSuccessMsg(""), 3500);
    } catch {
      setBrandErrorMsg(
        lang === "uz"
          ? "Brendni tahrirlashda xatolik yuz berdi"
          : "Не удалось переименовать бренд"
      );
    } finally {
      setBrandActionLoading(false);
    }
  };

  const handleDeleteBrand = async (brandName: string) => {
    const usedCount = products.filter((p) => p.brand === brandName).length;
    const confirmText =
      usedCount > 0
        ? lang === "uz"
          ? `«${brandName}» brendini o'chirasizmi? ${usedCount} ta mahsulotda brend «Brendsiz» ga o'zgaradi.`
          : `Удалить бренд «${brandName}»? У ${usedCount} товаров бренд будет заменен на «Без бренда».`
        : lang === "uz"
          ? `«${brandName}» brendini o'chirasizmi?`
          : `Удалить бренд «${brandName}»?`;

    if (!window.confirm(confirmText)) return;

    setBrandActionLoading(true);
    setBrandErrorMsg("");
    try {
      await deleteBrand(brandName);
      if (brand === brandName) {
        setBrand("Без бренда");
      }
      if (editingBrand === brandName) {
        setEditingBrand(null);
        setEditingBrandValue("");
      }
      setBrandSuccessMsg(
        lang === "uz"
          ? `«${brandName}» brendi o'chirildi.`
          : `Бренд «${brandName}» удалён.`
      );
      setTimeout(() => setBrandSuccessMsg(""), 3500);
    } catch {
      setBrandErrorMsg(
        lang === "uz"
          ? "Brendni o'chirishda xatolik yuz berdi"
          : "Не удалось удалить бренд"
      );
    } finally {
      setBrandActionLoading(false);
    }
  };
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const category = selectedCategories[0] || "";
  const [subcategory, setSubcategory] = useState("");

  const availableSubcategories = useMemo(() => {
    const list: { key: string; label: string }[] = [];
    const seen = new Set<string>();
    selectedCategories.forEach((catKey) => {
      const cat = categories.find((c) => c.key === catKey);
      if (cat?.subcategories) {
        cat.subcategories.forEach((sub) => {
          if (!seen.has(sub.key)) {
            seen.add(sub.key);
            const subLabel = lang === "uz" ? sub.labelUz : sub.labelRu;
            const catLabel = lang === "uz" ? cat.labelUz : cat.labelRu;
            list.push({
              key: sub.key,
              label: selectedCategories.length > 1 ? `${subLabel} (${catLabel})` : subLabel,
            });
          }
        });
      }
    });
    return list;
  }, [selectedCategories, categories, lang]);
  // Currency mode: "UZS" (сум) or "USD" ($ доллар)
  const [currencyMode, setCurrencyMode] = useState<"UZS" | "USD">("UZS");
  const [price, setPrice] = useState<string>("");
  const [oldPrice, setOldPrice] = useState<string>("");
  const [priceUsd, setPriceUsd] = useState<string>("");
  const [oldPriceUsd, setOldPriceUsd] = useState<string>("");

  const handlePriceChange = (raw: string) => {
    setPrice(formatNumberWithSpaces(raw));
  };

  const handleOldPriceChange = (raw: string) => {
    setOldPrice(formatNumberWithSpaces(raw));
  };

  const handlePriceUsdChange = (raw: string) => {
    const cleaned = raw.replace(/[^\d.,]/g, "").replace(",", ".");
    setPriceUsd(cleaned);
  };

  const handleOldPriceUsdChange = (raw: string) => {
    const cleaned = raw.replace(/[^\d.,]/g, "").replace(",", ".");
    setOldPriceUsd(cleaned);
  };

  // Convert USD price to UZS in real-time
  const convertedPriceUzs = useMemo(() => {
    const val = parseFloat(priceUsd.replace(",", "."));
    if (isNaN(val) || val <= 0 || !usdRate) return 0;
    return Math.round(val * usdRate);
  }, [priceUsd, usdRate]);

  const convertedOldPriceUzs = useMemo(() => {
    const val = parseFloat(oldPriceUsd.replace(",", "."));
    if (isNaN(val) || val <= 0 || !usdRate) return 0;
    return Math.round(val * usdRate);
  }, [oldPriceUsd, usdRate]);

  // Approximate USD for UZS input
  const approxUsd = useMemo(() => {
    const uzs = parseFormattedNumber(price);
    if (!uzs || !usdRate) return "";
    return (uzs / usdRate).toFixed(2);
  }, [price, usdRate]);

  const switchCurrencyMode = (newMode: "UZS" | "USD") => {
    if (newMode === currencyMode) return;
    if (newMode === "USD") {
      const uzs = parseFormattedNumber(price);
      if (uzs > 0 && usdRate > 0) {
        setPriceUsd((uzs / usdRate).toFixed(2).replace(/\.00$/, ""));
      }
      const oldUzs = parseFormattedNumber(oldPrice);
      if (oldUzs > 0 && usdRate > 0) {
        setOldPriceUsd((oldUzs / usdRate).toFixed(2).replace(/\.00$/, ""));
      }
    } else {
      const usd = parseFloat(priceUsd.replace(",", "."));
      if (!isNaN(usd) && usd > 0 && usdRate > 0) {
        setPrice(formatNumberWithSpaces(Math.round(usd * usdRate)));
      }
      const oldUsd = parseFloat(oldPriceUsd.replace(",", "."));
      if (!isNaN(oldUsd) && oldUsd > 0 && usdRate > 0) {
        setOldPrice(formatNumberWithSpaces(Math.round(oldUsd * usdRate)));
      }
    }
    setCurrencyMode(newMode);
  };
  const [inStock, setInStock] = useState(true);
  const [stockStatus, setStockStatus] = useState<StockStatus>("in_stock");
  const [priceOnQuestion, setPriceOnQuestion] = useState(false);
  const [badge, setBadge] = useState<string>("");
  const [rating, setRating] = useState<number>(5);

  // Sizes / Variations state
  const [hasSizes, setHasSizes] = useState(false);
  const [sizes, setSizes] = useState<ProductSize[]>([]);
  const [newSizeInput, setNewSizeInput] = useState("");
  const [newSizePrice, setNewSizePrice] = useState("");
  const [newSizeCurrency, setNewSizeCurrency] = useState<"UZS" | "USD">(currencyMode);

  // Sync newSizeCurrency when admin switches the product-level currency mode
  useEffect(() => {
    setNewSizeCurrency(currencyMode);
  }, [currencyMode]);

  const handleAddSize = (val?: string) => {
    const text = (val !== undefined ? val : newSizeInput).trim();
    const rawPrice = newSizePrice.replace(/\s/g, "").replace(",", ".");
    const enteredPrice = parseFloat(rawPrice) || (val !== undefined
      ? (currencyMode === "USD" ? parseFloat(priceUsd.replace(",", ".")) : parseFormattedNumber(price))
      : 0);
    if (!text || !enteredPrice || enteredPrice <= 0) return;
    const finalPrice = newSizeCurrency === "USD" ? Math.round(enteredPrice * usdRate) : Math.round(enteredPrice);
    const parts = parseSizeNames(text);
    setSizes((prev) => {
      const combined = [...prev];
      for (const part of parts) {
        if (!combined.some((size) => size.name === part)) {
          combined.push({ name: part, price: finalPrice, currency: newSizeCurrency, originalPrice: enteredPrice });
        }
      }
      return combined;
    });
    setNewSizeInput("");
    setNewSizePrice("");
  };

  const handleUpdateSize = (indexToUpdate: number, updates: Partial<ProductSize> & { currency?: "UZS" | "USD"; originalPrice?: number; displayPrice?: string }) => {
    setSizes((prev) =>
      prev.map((size, idx) => {
        if (idx !== indexToUpdate) return size;

        const nextName = updates.name !== undefined ? updates.name : size.name;
        const currentCurrency = size.currency || "UZS";

        // Handle currency switch
        if (updates.currency !== undefined && updates.currency !== currentCurrency) {
          const newCurrency = updates.currency;
          if (newCurrency === "USD") {
            // Switching to USD: convert stored UZS price to USD for display
            const usdVal = usdRate > 0 ? parseFloat((size.price / usdRate).toFixed(2)) : 0;
            return {
              ...size,
              name: nextName,
              currency: "USD",
              originalPrice: usdVal,
              displayPrice: usdVal > 0 ? String(usdVal) : "",
            };
          } else {
            // Switching back to UZS: keep the UZS price as-is
            return {
              ...size,
              name: nextName,
              currency: "UZS",
              originalPrice: size.price,
              displayPrice: size.price > 0 ? String(size.price) : "",
            };
          }
        }

        // Handle direct text price change
        if (updates.displayPrice !== undefined) {
          const raw = updates.displayPrice;
          const numVal = parseFloat(raw.replace(",", ".")) || 0;
          const finalPrice = currentCurrency === "USD"
            ? Math.round(numVal * usdRate)
            : Math.round(numVal);
          return {
            ...size,
            name: nextName,
            displayPrice: raw,
            originalPrice: numVal,
            price: finalPrice,
          };
        }

        // Handle price change
        if (updates.originalPrice !== undefined) {
          const origPrice = updates.originalPrice;
          const finalPrice = currentCurrency === "USD"
            ? Math.round(origPrice * usdRate)
            : Math.round(origPrice);
          return {
            ...size,
            name: nextName,
            originalPrice: origPrice,
            price: finalPrice,
            displayPrice: origPrice > 0 ? String(origPrice) : "",
          };
        }

        const nextPrice = updates.price !== undefined ? Math.max(0, Math.round(Number(updates.price) || 0)) : size.price;
        return { ...size, name: nextName, price: nextPrice, displayPrice: nextPrice > 0 ? String(nextPrice) : "" };
      })
    );
  };

  const handleRemoveSize = (indexToRemove: number) => {
    setSizes((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  // Images state: array of images (first image is primary cover photo)
  const [imagesList, setImagesList] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [descRu, setDescRu] = useState("");
  const [descUz, setDescUz] = useState("");

  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);

  // Specs state: array of { key, value }
  const [specsList, setSpecsList] = useState<{ key: string; value: string }[]>([
    { key: "", value: "" },
  ]);

  const [error, setError] = useState<string | null>(null);
  const [translatingName, setTranslatingName] = useState(false);
  const [translatingDesc, setTranslatingDesc] = useState(false);

  // Initialize form when opening or changing productToEdit
  useEffect(() => {
    if (productToEdit) {
      setName(productToEdit.name);
      setNameUz(productToEdit.nameUz || productToEdit.name);
      setBrand(productToEdit.brand);
      const existingCats = (productToEdit.categories && productToEdit.categories.length > 0)
        ? productToEdit.categories
        : (productToEdit.category ? [productToEdit.category] : ["drills"]);
      setSelectedCategories(existingCats);
      setSubcategory(productToEdit.subcategory || "");
      const origCurrency = productToEdit.specs?._origCurrency;
      const origPrice = productToEdit.specs?._origPrice;
      const origOldPrice = productToEdit.specs?._origOldPrice;

      if (origCurrency === "USD" && origPrice) {
        setCurrencyMode("USD");
        setPriceUsd(origPrice);
        setOldPriceUsd(origOldPrice || "");
        setPrice(formatNumberWithSpaces(productToEdit.price));
        setOldPrice(productToEdit.oldPrice ? formatNumberWithSpaces(productToEdit.oldPrice) : "");
      } else {
        setCurrencyMode("UZS");
        setPrice(formatNumberWithSpaces(productToEdit.price));
        setOldPrice(productToEdit.oldPrice ? formatNumberWithSpaces(productToEdit.oldPrice) : "");
        if (usdRate > 0) {
          setPriceUsd(parseFloat((productToEdit.price / usdRate).toFixed(2)).toString());
          setOldPriceUsd(productToEdit.oldPrice ? parseFloat((productToEdit.oldPrice / usdRate).toFixed(2)).toString() : "");
        } else {
          setPriceUsd("");
          setOldPriceUsd("");
        }
      }
      const initialStockStatus: StockStatus =
        productToEdit.stockStatus ||
        ((productToEdit.specs as Record<string, any>)?._stockStatus as StockStatus) ||
        (productToEdit.inStock ? "in_stock" : "out_of_stock");
      setStockStatus(initialStockStatus);
      setInStock(initialStockStatus !== "out_of_stock");
      setPriceOnQuestion(
        productToEdit.priceOnQuestion ||
        (productToEdit.specs as Record<string, any>)?._priceOnQuestion === "true" ||
        false
      );
      setBadge(productToEdit.badge || "");
      setRating(productToEdit.rating || 5);

      const existingSizes = productToEdit.sizes && productToEdit.sizes.length > 0 ? productToEdit.sizes : [];
      setSizes(existingSizes);
      setHasSizes(existingSizes.length > 0);
      setNewSizeInput("");
      setNewSizePrice("");
      setNewSizeCurrency(origCurrency === "USD" ? "USD" : "UZS");

      const existingImages = productToEdit.images && productToEdit.images.length > 0
        ? productToEdit.images
        : (productToEdit.image ? [productToEdit.image] : []);
      setImagesList(existingImages);

      setDescRu(productToEdit.descRu || "");
      setDescUz(productToEdit.descUz || "");
      setSlug(productToEdit.slug);
      setSlugManuallyEdited(true);

      const parsedSpecs = Object.entries(productToEdit.specs || {})
        .filter(([k]) => !k.startsWith("_"))
        .map(([k, v]) => ({
          key: k,
          value: v,
        }));
      setSpecsList(parsedSpecs.length > 0 ? parsedSpecs : [{ key: "", value: "" }]);
    } else {
      // Defaults for new product: empty imagesList, user must select files
      setName("");
      setNameUz("");
      setBrand("Makita");
      setCustomBrand("");
      setSelectedCategories([]);
      setSubcategory("");
      setCurrencyMode("UZS");
      setPrice("");
      setOldPrice("");
      setPriceUsd("");
      setOldPriceUsd("");
      setStockStatus("in_stock");
      setInStock(true);
      setPriceOnQuestion(false);
      setBadge("");
      setRating(5);
      setSizes([]);
      setHasSizes(false);
      setNewSizeInput("");
      setNewSizePrice("");
      setNewSizeCurrency("UZS");
      setImagesList([]);
      setDescRu("");
      setDescUz("");
      setSlug("");
      setSlugManuallyEdited(false);
      setSpecsList([
        { key: "", value: "" },
      ]);
    }
    setError(null);
    setActiveTab("general");
  }, [productToEdit, isOpen]);

  // Process files from file input or drag-and-drop
  const processFiles = async (fileList: FileList | File[]) => {
    const rawFiles = Array.from(fileList);
    const validImageFiles = rawFiles.filter(
      (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|svg|avif|bmp)$/i.test(f.name)
    );
    if (validImageFiles.length === 0) {
      alert(
        lang === "uz"
          ? "Iltimos, rasm fayllarini tanlang (JPG, PNG, WEBP, GIF, SVG)"
          : "Пожалуйста, выберите файлы изображений (JPG, PNG, WEBP, GIF, SVG)"
      );
      return;
    }

    setUploadingImages(true);
    try {
      const uploadPromises = validImageFiles.map((file) => uploadMediaFile(file, "products"));
      const results = await Promise.all(uploadPromises);
      const urls = results.map((r) => r.url).filter(Boolean);
      setImagesList((prev) => [...prev, ...urls]);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      console.error("Image upload error:", err);
      alert(
        lang === "uz"
          ? "Fayllarni yuklashda xatolik yuz berdi. Qayta urinib ko'ring."
          : "Произошла ошибка при загрузке файлов. Попробуйте еще раз."
      );
    } finally {
      setUploadingImages(false);
    }
  };

  // Handle adding multiple images from local computer files
  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(e.target.files);
    }
  };

  // Drag-and-drop handlers for images
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setImagesList((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSetMainImage = (indexToMakeMain: number) => {
    setImagesList((prev) => {
      const target = prev[indexToMakeMain];
      const rest = prev.filter((_, idx) => idx !== indexToMakeMain);
      return [target, ...rest];
    });
  };

  const handleMoveImage = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= imagesList.length) return;
    setImagesList((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, item);
      return copy;
    });
  };

  // Auto-generate slug when name changes (if not manually edited)
  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugManuallyEdited) {
      setSlug(slugify(val));
    }
  };

  // Auto-translate name RU→UZ
  const handleTranslateName = useCallback(async () => {
    if (!name.trim()) return;
    setTranslatingName(true);
    const result = await translateText(name);
    setTranslatingName(false);
    if (result) setNameUz(result);
  }, [name]);

  // Auto-translate description RU→UZ
  const handleTranslateDesc = useCallback(async () => {
    if (!descRu.trim()) return;
    setTranslatingDesc(true);
    const result = await translateText(descRu);
    setTranslatingDesc(false);
    if (result) setDescUz(result);
  }, [descRu]);

  const handleAddSpec = () => {
    setSpecsList([...specsList, { key: "", value: "" }]);
  };

  const handleRemoveSpec = (idx: number) => {
    setSpecsList(specsList.filter((_, i) => i !== idx));
  };

  const handleSpecChange = (idx: number, field: "key" | "value", val: string) => {
    const updated = [...specsList];
    updated[idx][field] = val;
    setSpecsList(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(
        lang === "uz"
          ? "Iltimos, mahsulot nomini kiriting."
          : "Пожалуйста, укажите название товара."
      );
      setActiveTab("general");
      return;
    }

    let finalUzsPrice: number;
    let finalOldUzsPrice: number | undefined;

    if (currencyMode === "USD") {
      const parsedUsd = parseFloat(priceUsd.replace(",", "."));
      if (isNaN(parsedUsd) || parsedUsd <= 0) {
        setError(
          lang === "uz"
            ? "Iltimos, mahsulot narxini dollarda to'g'ri ko'rsating (masalan: 65 yoki 61.36)."
            : "Пожалуйста, укажите корректную цену товара в долларах (например: 65 или 61.36)."
        );
        setActiveTab("general");
        return;
      }
      finalUzsPrice = Math.round(parsedUsd * usdRate);

      if (oldPriceUsd.trim()) {
        const parsedOldUsd = parseFloat(oldPriceUsd.replace(",", "."));
        if (!isNaN(parsedOldUsd) && parsedOldUsd > 0) {
          finalOldUzsPrice = Math.round(parsedOldUsd * usdRate);
        }
      }
    } else {
      finalUzsPrice = parseFormattedNumber(price);
      if (isNaN(finalUzsPrice) || finalUzsPrice <= 0) {
        setError(
          lang === "uz"
            ? "Iltimos, mahsulot narxini so'mda to'g'ri ko'rsating."
            : "Пожалуйста, укажите корректную стоимость товара в сумах."
        );
        setActiveTab("general");
        return;
      }
      if (oldPrice.trim()) {
        const parsedOld = parseFormattedNumber(oldPrice);
        if (!isNaN(parsedOld) && parsedOld > 0) {
          finalOldUzsPrice = parsedOld;
        }
      }
    }

    if (selectedCategories.length === 0) {
      setError(
        lang === "uz"
          ? "Iltimos, mahsulot uchun kamida bitta kategoriya tanlang."
          : "Пожалуйста, выберите хотя бы одну категорию для товара."
      );
      setActiveTab("general");
      return;
    }

    const effectiveBrand = brand.trim() || (customBrand.trim() || "Без бренда");
    if (effectiveBrand !== "Без бренда") {
      addBrand(effectiveBrand);
    }

    const specsRecord: Record<string, string> = {};
    specsList.forEach((item) => {
      if (item.key.trim() && item.value.trim() && !item.key.startsWith("_orig")) {
        specsRecord[item.key.trim()] = item.value.trim();
      }
    });

    if (currencyMode === "USD") {
      specsRecord._origPrice = priceUsd.trim().replace(",", ".");
      specsRecord._origCurrency = "USD";
      if (oldPriceUsd.trim()) {
        specsRecord._origOldPrice = oldPriceUsd.trim().replace(",", ".");
      }
    } else {
      delete specsRecord._origPrice;
      delete specsRecord._origCurrency;
      delete specsRecord._origOldPrice;
    }

    specsRecord._stockStatus = stockStatus;
    if (priceOnQuestion) {
      specsRecord._priceOnQuestion = "true";
    } else {
      delete specsRecord._priceOnQuestion;
    }

    const parsedOldPrice = finalOldUzsPrice;
    const parsedPrice = finalUzsPrice;
    const primaryImage = imagesList[0] || "";
    const effectiveCategories = selectedCategories.length > 0 ? selectedCategories : [categories[0]?.key || "drills"];
    const effectiveCategory = effectiveCategories[0];
    const effectiveInStock = stockStatus !== "out_of_stock";

    if (productToEdit) {
      const effectiveSizes = hasSizes ? sizes.filter((s) => s.name.trim().length > 0 && s.price > 0) : undefined;
      const effectiveDescRu = descRu.trim() || `Качественный инструмент ${name.trim()} с официальной гарантией.`;
      const effectiveDescUz = descUz.trim() || `${name.trim()} rasmiy kafolatli sifatli asbob.`;
      const effectiveSlug = slug.trim() || slugify(name.trim());

      try {
        await updateProduct(productToEdit.id, {
          name: name.trim(),
          nameUz: nameUz.trim() || name.trim(),
          brand: effectiveBrand,
          category: effectiveCategory,
          categories: effectiveCategories,
          subcategory: subcategory || undefined,
          price: parsedPrice,
          oldPrice: parsedOldPrice,
          inStock: effectiveInStock,
          stockStatus,
          priceOnQuestion,
          badge: badge || undefined,
          rating,
          image: primaryImage,
          images: imagesList,
          descRu: effectiveDescRu,
          descUz: effectiveDescUz,
          slug: effectiveSlug,
          specs: specsRecord,
          sizes: effectiveSizes,
        });

        onSuccess({
          ...productToEdit,
          name: name.trim(),
          nameUz: nameUz.trim() || name.trim(),
          brand: effectiveBrand,
          price: parsedPrice,
          oldPrice: parsedOldPrice,
          image: primaryImage,
          images: imagesList,
          category: effectiveCategory,
          categories: effectiveCategories,
          subcategory: subcategory || undefined,
          slug: effectiveSlug,
          sizes: effectiveSizes,
          inStock: effectiveInStock,
          stockStatus,
          descRu: effectiveDescRu,
          descUz: effectiveDescUz,
          specs: specsRecord,
        });
        onClose();
      } catch (err: any) {
        console.error("Update error:", err);
        setError(lang === "uz" ? `Xatolik: ${err.message || err}` : `Ошибка сохранения: ${err.message || err}`);
        return;
      }
    } else {
      const effectiveSizes = hasSizes ? sizes.filter((s) => s.name.trim().length > 0 && s.price > 0) : undefined;
      const effectiveDescRu = descRu.trim() || `Качественный инструмент ${name.trim()} с официальной гарантией.`;
      const effectiveDescUz = descUz.trim() || `${name.trim()} rasmiy kafolatli sifatli asbob.`;
      const effectiveSlug = slug.trim() || slugify(name.trim());

      try {
        const created = await addProduct({
          name: name.trim(),
          nameUz: nameUz.trim() || name.trim(),
          brand: effectiveBrand,
          category: effectiveCategory,
          categories: effectiveCategories,
          subcategory: subcategory || undefined,
          price: parsedPrice,
          oldPrice: parsedOldPrice,
          inStock: effectiveInStock,
          stockStatus,
          priceOnQuestion,
          badge: badge || undefined,
          rating,
          image: primaryImage,
          images: imagesList,
          descRu: effectiveDescRu,
          descUz: effectiveDescUz,
          slug: effectiveSlug,
          type: "corded",
          specs: specsRecord,
          sizes: effectiveSizes,
        });

        if (created) {
          onSuccess(created);
        }
        onClose();
      } catch (err: any) {
        console.error("Create error:", err);
        setError(lang === "uz" ? `Xatolik: ${err.message || err}` : `Ошибка добавления: ${err.message || err}`);
        return;
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-3xl rounded-2xl sm:rounded-3xl shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[96vh] sm:max-h-[90vh]">
        {/* Modal Header */}
        <div className="bg-white text-gray-900 px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between border-b border-gray-100 shrink-0">
          <div>
            <h2
              className="text-lg sm:text-xl font-bold tracking-wide text-gray-900"
              style={{ fontFamily: "Barlow Condensed, sans-serif" }}
            >
              {productToEdit ? t.editTitle : t.createTitle}
            </h2>
            <p className="text-[11px] sm:text-xs text-gray-400">
              {productToEdit
                ? `ID: #${productToEdit.id} | ${productToEdit.slug}`
                : (lang === "uz" ? "Minimall katalogiga mahsulot joylash uchun ma'lumotlarni to'ldiring" : "Заполните данные для публикации товара в каталоге Minimall")}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-gray-100 px-2 sm:px-6 bg-gray-50/70 shrink-0 overflow-x-auto scrollbar-hide">
          <button
            type="button"
            onClick={() => setActiveTab("general")}
            className={`py-3 px-3 sm:px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "general"
                ? "border-red-600 text-red-600 bg-white"
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            1. {t.tabGeneral}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("media")}
            className={`py-3 px-3 sm:px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "media"
                ? "border-red-600 text-red-600 bg-white"
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            2. {t.tabMedia} <span className="text-[10px] font-normal text-gray-400">({lang === "uz" ? "ixtiyoriy" : "необязательно"})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("specs")}
            className={`py-3 px-3 sm:px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "specs"
                ? "border-red-600 text-red-600 bg-white"
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            3. {t.tabSpecs}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("seo")}
            className={`py-3 px-3 sm:px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "seo"
                ? "border-red-600 text-red-600 bg-white"
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            4. {t.tabSeo}
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col justify-between">
          {error && (
            <div className="mb-4 bg-red-50 text-red-700 border border-red-200 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: General */}
          {activeTab === "general" && (
            <div className="space-y-4">
              {/* Quick-add guidance tip */}
              <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200/70 text-emerald-950 px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2.5">
                <span className="text-base">⚡</span>
                <span className="font-medium text-[11px] sm:text-xs text-emerald-900">
                  {lang === "uz"
                    ? "Tezkor qo'shish: faqat nom va narxni kiritib saqlashingiz mumkin. Rasmlar, tavsif va parametrlarni istalgan paytda keyinroq qo'shish mumkin."
                    : "Быстрое добавление: достаточно указать только название и цену. Фотографии, описание и характеристики можно добавить в любой момент позже."}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    {t.nameRu} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === "uz" ? "masalan: Zarbali drel Makita HP1630" : "например: Ударная дрель Makita HP1630"}
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-700">
                      {t.nameUz}
                    </label>
                    <button
                      type="button"
                      onClick={handleTranslateName}
                      disabled={translatingName || !name.trim()}
                      className="text-[11px] text-red-600 hover:text-red-700 font-bold cursor-pointer disabled:opacity-40"
                    >
                      {translatingName ? t.translating : t.translateToUz}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder={lang === "uz" ? "O'zbek tilidagi nomi..." : "Название на узбекском..."}
                    value={nameUz}
                    onChange={(e) => setNameUz(e.target.value)}
                    className="w-full text-sm px-3.5 py-2.5 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Brand Selector with Fuzzy Search & New Brand Addition */}
                <div ref={brandDropdownRef} className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-700">
                      {t.brand} <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddBrandInline((prev) => !prev);
                        setBrandDropdownOpen(true);
                      }}
                      className="text-[11px] text-red-600 hover:text-red-700 font-bold cursor-pointer hover:underline"
                    >
                      + {lang === "uz" ? "Brend qo'shish" : "Добавить бренд"}
                    </button>
                  </div>

                  {/* Brand Display Trigger */}
                  <div
                    onClick={() => setBrandDropdownOpen((prev) => !prev)}
                    className="w-full text-sm px-3.5 py-2.5 border border-gray-200 hover:border-red-400 rounded-xl bg-white flex items-center justify-between cursor-pointer shadow-2xs transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${brand === "Без бренда" ? "bg-gray-400" : "bg-red-600"}`} />
                      <span className="font-bold text-gray-900 truncate">
                        {brand === "Без бренда"
                          ? (lang === "uz" ? "🏷️ Brendsiz" : "🏷️ Без бренда")
                          : (brand || (lang === "uz" ? "Brendni tanlang" : "Выберите бренд"))}
                      </span>
                    </div>
                    <svg
                      className={`w-4 h-4 text-gray-400 transition-transform duration-200 shrink-0 ${
                        brandDropdownOpen ? "rotate-180" : ""
                      }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>

                  {/* Success notification if brand was just created */}
                  {brandSuccessMsg && (
                    <div className="mt-1.5 p-2 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] rounded-lg font-medium animate-fadeIn flex items-center gap-1.5">
                      <span>✓</span>
                      <span>{brandSuccessMsg}</span>
                    </div>
                  )}

                  {/* Dropdown Menu */}
                  {brandDropdownOpen && (
                    <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white border border-gray-200 rounded-2xl shadow-xl p-3 space-y-2.5 animate-fadeIn">
                      {/* Search Bar inside dropdown */}
                      <div className="relative">
                        <input
                          type="text"
                          value={brandSearchQuery}
                          onChange={(e) => setBrandSearchQuery(e.target.value)}
                          placeholder={lang === "uz" ? "Brend qidirish (masalan: Bosch)..." : "Поиск бренда (напр. Bosch, Sparta)..."}
                          autoFocus
                          className="w-full text-xs pl-8 pr-7 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500 bg-gray-50/70 focus:bg-white transition-colors"
                        />
                        <svg
                          className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        {brandSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setBrandSearchQuery("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-xs font-bold cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      {/* Option: Без бренда (No brand) */}
                      {(!brandSearchQuery || "без бренда".includes(brandSearchQuery.toLowerCase()) || "brendsiz".includes(brandSearchQuery.toLowerCase()) || "no brand".includes(brandSearchQuery.toLowerCase())) && (
                        <button
                          type="button"
                          onClick={() => {
                            setBrand("Без бренда");
                            setBrandDropdownOpen(false);
                            setBrandSearchQuery("");
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer border ${
                            brand === "Без бренда"
                              ? "bg-gray-900 text-white font-bold border-gray-900 shadow-xs"
                              : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:text-gray-900"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span>🏷️</span>
                            <span className="font-semibold">{lang === "uz" ? "Brendsiz" : "Без бренда"}</span>
                          </div>
                          {brand === "Без бренда" && <span>✓</span>}
                        </button>
                      )}

                      {/* Inline Add Brand Input */}
                      {(showAddBrandInline || (brandSearchQuery.trim() && !brands.some((b) => b.toLowerCase() === brandSearchQuery.trim().toLowerCase()))) && (
                        <div className="p-2.5 bg-red-50/60 rounded-xl border border-red-200/80 space-y-1.5">
                          <div className="text-[11px] font-bold text-gray-800">
                            {lang === "uz" ? "Tizimga yangi brend qo'shish:" : "Добавить новый бренд в систему:"}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newBrandInput || brandSearchQuery}
                              onChange={(e) => setNewBrandInput(e.target.value)}
                              placeholder={lang === "uz" ? "Yangi brend nomi..." : "Название нового бренда..."}
                              className="flex-1 text-xs px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-red-500"
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleCreateNewBrand(newBrandInput || brandSearchQuery);
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleCreateNewBrand(newBrandInput || brandSearchQuery)}
                              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer shadow-xs shrink-0"
                            >
                              + {lang === "uz" ? "Saqlash" : "Сохранить"}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Brand Error */}
                      {brandErrorMsg && (
                        <div className="p-2 bg-red-50 border border-red-200 text-red-700 text-[11px] rounded-lg font-medium">
                          {brandErrorMsg}
                        </div>
                      )}

                      {/* Brand List */}
                      <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                        {matchingBrands.length === 0 ? (
                          <div className="py-3 text-center text-xs text-gray-500">
                            <div>{lang === "uz" ? "Brend topilmadi" : "Бренд не найден"}</div>
                            {brandSearchQuery && (
                              <button
                                type="button"
                                onClick={() => handleCreateNewBrand(brandSearchQuery)}
                                className="mt-1.5 inline-flex items-center gap-1 text-red-600 hover:underline font-bold cursor-pointer"
                              >
                                <span>+ {lang === "uz" ? `«${brandSearchQuery}» brendini qo'shish` : `Добавить «${brandSearchQuery}» во все фильтры сайта`}</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          matchingBrands.map((b) => {
                            const isSelected = brand === b;
                            const isEditing = editingBrand === b;

                            if (isEditing) {
                              return (
                                <div
                                  key={b}
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-1.5 p-1 bg-amber-50/80 border border-amber-200 rounded-lg"
                                >
                                  <input
                                    type="text"
                                    value={editingBrandValue}
                                    onChange={(e) => setEditingBrandValue(e.target.value)}
                                    disabled={brandActionLoading}
                                    autoFocus
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleSaveEditedBrand(b, editingBrandValue);
                                      } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        setEditingBrand(null);
                                        setEditingBrandValue("");
                                      }
                                    }}
                                    className="flex-1 min-w-0 text-xs px-2 py-1 bg-white border border-amber-300 rounded-md focus:outline-none focus:border-red-500 text-gray-900"
                                  />
                                  <button
                                    type="button"
                                    disabled={brandActionLoading || !editingBrandValue.trim()}
                                    onClick={() => handleSaveEditedBrand(b, editingBrandValue)}
                                    title={lang === "uz" ? "Saqlash" : "Сохранить"}
                                    className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-md cursor-pointer shrink-0"
                                  >
                                    {brandActionLoading ? "..." : "✓"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={brandActionLoading}
                                    onClick={() => {
                                      setEditingBrand(null);
                                      setEditingBrandValue("");
                                    }}
                                    title={lang === "uz" ? "Bekor qilish" : "Отмена"}
                                    className="px-2 py-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-bold rounded-md cursor-pointer shrink-0"
                                  >
                                    ✕
                                  </button>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={b}
                                className={`group w-full rounded-lg text-xs flex items-center justify-between transition-colors ${
                                  isSelected
                                    ? "bg-red-600 text-white font-bold shadow-xs"
                                    : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBrand(b);
                                    setBrandDropdownOpen(false);
                                    setBrandSearchQuery("");
                                    setEditingBrand(null);
                                  }}
                                  className="flex-1 min-w-0 text-left px-3 py-1.5 flex items-center gap-2 cursor-pointer truncate"
                                >
                                  <span className="truncate">{b}</span>
                                  {isSelected && <span className="shrink-0">✓</span>}
                                </button>
                                <div className="flex items-center gap-0.5 pr-1.5 shrink-0 opacity-80 group-hover:opacity-100">
                                  <button
                                    type="button"
                                    disabled={brandActionLoading}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingBrand(b);
                                      setEditingBrandValue(b);
                                      setBrandErrorMsg("");
                                    }}
                                    title={lang === "uz" ? "Brendni tahrirlash" : "Редактировать бренд"}
                                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                                      isSelected
                                        ? "hover:bg-red-700 text-white"
                                        : "hover:bg-gray-200 text-gray-500 hover:text-gray-800"
                                    }`}
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={brandActionLoading}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteBrand(b);
                                    }}
                                    title={lang === "uz" ? "Brendni o'chirish" : "Удалить бренд"}
                                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                                      isSelected
                                        ? "hover:bg-red-700 text-white"
                                        : "hover:bg-red-100 text-gray-400 hover:text-red-600"
                                    }`}
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-gray-700">
                      {t.category}
                      <span className="ml-1 text-red-500 font-normal">
                        ({lang === "uz" ? "bir nechtasini tanlash mumkin" : "можно выбрать несколько"})
                      </span>
                    </label>
                    <span className="text-[11px] text-gray-400">
                      {lang === "uz" ? "★ Birinchisi — asosiy" : "★ Первая в списке — основная"}
                    </span>
                  </div>
                  <CustomMultiSelect
                    values={selectedCategories}
                    onChange={(vals) => {
                      setSelectedCategories(vals);
                    }}
                    placeholder={lang === "uz" ? "Kategoriyalarni tanlang (birinchi tanlangani asosiy bo'ladi)..." : "Выберите категории (первая выбранная станет основной)..."}
                    searchPlaceholder={lang === "uz" ? "🔍 Kategoriyani qidirish..." : "🔍 Поиск по категориям..."}
                    primaryLabel={lang === "uz" ? "★ Asosiy" : "★ Основная"}
                    makePrimaryTooltip={lang === "uz" ? "Asosiy qilish" : "Сделать основной"}
                    options={categories.map((c) => ({
                      value: c.key,
                      label: lang === "uz" ? c.labelUz : c.labelRu,
                      icon: c.icon,
                    }))}
                  />

                  {/* Primary category active state & quick switcher */}
                  {selectedCategories.length === 1 && (
                    <div className="mt-2 px-3 py-2 bg-emerald-50/70 border border-emerald-200/80 rounded-xl text-xs text-emerald-900 flex items-center gap-2">
                      <span className="text-sm">⭐</span>
                      <span>
                        {lang === "uz" ? "Asosiy kategoriya:" : "Основная категория:"}{" "}
                        <strong className="text-emerald-950 font-bold">
                          {categories.find((c) => c.key === selectedCategories[0])?.labelRu || selectedCategories[0]}
                        </strong>
                        <span className="text-emerald-700 ml-1 text-[11px]">
                          ({lang === "uz" ? "birinchi tanlandi" : "выбрана первой"})
                        </span>
                      </span>
                    </div>
                  )}

                  {selectedCategories.length > 1 && (
                    <div className="mt-2.5 p-3 bg-gradient-to-r from-amber-50/80 via-orange-50/50 to-amber-50/80 border border-amber-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                          <span className="text-amber-500 text-sm">⭐</span>
                          <span>{lang === "uz" ? "Asosiy kategoriya (bosing va o'zgartiring):" : "Основная категория (нажмите для смены):"}</span>
                        </div>
                        <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-700 bg-amber-200/60 px-2 py-0.5 rounded-md">
                          {lang === "uz" ? "1-toifa vitrinada" : "Главная на витрине"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedCategories.map((catKey, idx) => {
                          const cat = categories.find((c) => c.key === catKey);
                          const isMain = idx === 0;
                          const label = cat ? (lang === "uz" ? cat.labelUz : cat.labelRu) : catKey;
                          return (
                            <button
                              key={catKey}
                              type="button"
                              onClick={() => {
                                setSelectedCategories([catKey, ...selectedCategories.filter((k) => k !== catKey)]);
                              }}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                                isMain
                                  ? "bg-red-600 text-white shadow-sm ring-2 ring-red-500/30 scale-102"
                                  : "bg-white text-gray-700 border border-amber-200/90 hover:border-red-400 hover:text-red-600 hover:bg-white active:scale-98"
                              }`}
                            >
                              <span>{isMain ? "★" : "☆"}</span>
                              {cat?.icon && <span>{cat.icon}</span>}
                              <span>{label}</span>
                              {isMain && (
                                <span className="text-[10px] bg-white/25 px-1.5 py-0.2 rounded font-black">
                                  {lang === "uz" ? "Asosiy" : "Основная"}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-amber-900/80 leading-tight">
                        {lang === "uz"
                          ? "Mahsulot barcha tanlangan toifalarda ko'rinadi, lekin do'kon vitrinasi va asosiy filtrlarda aynan asosiy kategoriya sifatida ko'rsatiladi."
                          : "Товар будет отображаться во всех выбранных категориях, но на главной витрине магазина привязан к основной категории."}
                      </p>
                    </div>
                  )}
                </div>

                {/* Subcategory selector */}
                {availableSubcategories.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      {t.subcategory}
                      <span className="ml-1 text-gray-400 font-normal">({lang === "uz" ? "ixtiyoriy" : "необязательно"})</span>
                    </label>
                    <CustomSelect
                      value={subcategory}
                      onChange={(val) => setSubcategory(val)}
                      searchable
                      searchPlaceholder={lang === "uz" ? "🔍 Kichik toifani qidirish..." : "🔍 Поиск подкатегории..."}
                      placeholder={lang === "uz" ? "— Kichik toifasiz —" : "— Без подкатегории —"}
                      options={[
                        { value: "", label: lang === "uz" ? "— Kichik toifasiz —" : "— Без подкатегории —" },
                        ...availableSubcategories.map((s) => ({
                          value: s.key,
                          label: s.label,
                        })),
                      ]}
                    />
                  </div>
                )}
              </div>

              {/* Currency Selector Toolbar */}
              <div className="p-3 bg-gradient-to-r from-gray-50 via-slate-50 to-emerald-50/40 rounded-2xl border border-gray-200/90 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-800">
                      {lang === "uz" ? "Narx kiritish valyutasi:" : "Валюта ввода цены:"}
                    </span>
                    <div className="inline-flex p-0.5 bg-white border border-gray-200 rounded-xl shadow-2xs">
                      <button
                        type="button"
                        onClick={() => switchCurrencyMode("UZS")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                          currencyMode === "UZS"
                            ? "bg-red-600 text-white shadow-xs"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                        }`}
                      >
                        <span>🇺🇿</span>
                        <span>UZS ({lang === "uz" ? "so'm" : "в сумах"})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchCurrencyMode("USD")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                          currencyMode === "USD"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                        }`}
                      >
                        <span>💵</span>
                        <span>USD ($ {lang === "uz" ? "dollarda" : "в долларах"})</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-gray-600 bg-white px-3 py-1 rounded-xl border border-emerald-100 shadow-2xs self-start sm:self-auto">
                    <span className="text-gray-400 font-medium">{lang === "uz" ? "Kurs:" : "Курс:"}</span>
                    <span className="font-extrabold text-emerald-700">
                      1$ = {formatNumberWithSpaces(usdRate)} {lang === "uz" ? "so'm" : "сум"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {currencyMode === "USD" ? (
                    <>
                      {/* Price in USD */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {lang === "uz" ? "Chakana narxi ($ USD)" : "Розничная цена ($ USD)"} <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            inputMode="decimal"
                            required
                            placeholder="65.00"
                            value={priceUsd}
                            onChange={(e) => handlePriceUsdChange(e.target.value)}
                            className="w-full text-sm font-semibold px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-emerald-700 font-bold">
                            $ USD
                          </span>
                        </div>
                        {convertedPriceUzs > 0 ? (
                          <div className="mt-1.5 p-2 bg-emerald-50 border border-emerald-200 rounded-xl text-xs flex items-center justify-between text-emerald-950 animate-fade-in">
                            <span className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                              <span>⚡</span>
                              <span>{lang === "uz" ? "Saytda so'mda bo'ladi:" : "На сайте сохранится:"}</span>
                            </span>
                            <span className="font-black text-sm text-emerald-900">
                              {formatNumberWithSpaces(convertedPriceUzs)} UZS
                            </span>
                          </div>
                        ) : (
                          <p className="mt-1 text-[11px] text-gray-400">
                            {lang === "uz"
                              ? "Dollardagi narxni kiriting — sayt avtomatik so'mga aylantiradi"
                              : "Введите цену в долларах — система пересчитает в сумы по курсу"}
                          </p>
                        )}
                      </div>

                      {/* Old Price in USD */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {lang === "uz" ? "Eski narxi ($ USD)" : "Старая цена ($ USD)"}
                          <span className="ml-1 text-gray-400 font-normal">({lang === "uz" ? "chegirma uchun" : "для скидки"})</span>
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="80.00"
                            value={oldPriceUsd}
                            onChange={(e) => handleOldPriceUsdChange(e.target.value)}
                            className="w-full text-sm px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-emerald-700 font-bold">
                            $ USD
                          </span>
                        </div>
                        {convertedOldPriceUzs > 0 && (
                          <div className="mt-1.5 p-2 bg-gray-50 border border-gray-200 rounded-xl text-xs flex items-center justify-between text-gray-700 animate-fade-in">
                            <span className="text-[11px] font-medium text-gray-500">
                              {lang === "uz" ? "Saytda (chizilgan):" : "На сайте (зачёркнутая):"}
                            </span>
                            <span className="font-bold line-through text-gray-800">
                              {formatNumberWithSpaces(convertedOldPriceUzs)} UZS
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Price in UZS */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {t.price} (UZS) <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            inputMode="numeric"
                            required
                            placeholder="850 000"
                            value={price}
                            onChange={(e) => handlePriceChange(e.target.value)}
                            className="w-full text-sm px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-gray-400 font-medium">
                            UZS
                          </span>
                        </div>
                        {approxUsd && parseFloat(approxUsd) > 0 && (
                          <div className="mt-1 text-[11px] text-gray-400 flex items-center gap-1">
                            <span>≈ ${approxUsd}</span>
                            <span className="text-gray-400">({lang === "uz" ? "kurs bo'yicha" : "по текущему курсу"})</span>
                          </div>
                        )}
                      </div>

                      {/* Old Price in UZS */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {t.oldPrice} (UZS)
                          <span className="ml-1 text-gray-400 font-normal">({lang === "uz" ? "chegirma uchun" : "для скидки"})</span>
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="1 050 000"
                            value={oldPrice}
                            onChange={(e) => handleOldPriceChange(e.target.value)}
                            className="w-full text-sm px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-gray-400 font-medium">
                            UZS
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Price on Question toggle */}
              <label
                className={`flex items-center gap-3 p-3.5 rounded-2xl border cursor-pointer select-none transition-all ${
                  priceOnQuestion
                    ? "bg-amber-50 border-amber-300 shadow-sm ring-1 ring-amber-200"
                    : "bg-gray-50 border-gray-200 hover:border-amber-200 hover:bg-amber-50/40"
                }`}
              >
                {/* Custom toggle switch */}
                <div className="relative shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={priceOnQuestion}
                    onChange={(e) => setPriceOnQuestion(e.target.checked)}
                  />
                  <div
                    className={`w-10 h-5 rounded-full transition-colors duration-200 ${
                      priceOnQuestion ? "bg-amber-500" : "bg-gray-300"
                    }`}
                  />
                  <div
                    className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${
                      priceOnQuestion ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                    <span>❓</span>
                    <span>
                      {lang === "uz" ? "Narx «Под вопросом»" : "Цена «Под вопросом»"}
                    </span>
                    {priceOnQuestion && (
                      <span className="ml-1 px-1.5 py-0.5 bg-amber-500 text-white text-[10px] font-bold rounded-full">ВКЛ</span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {priceOnQuestion
                      ? (lang === "uz"
                          ? "Xaridor narxni Telegram orqali admindan so'rashi kerak bo'ladi."
                          : "Покупатель увидит кнопку «Уточнить цену» — цена отображается как приблизительная.")
                      : (lang === "uz"
                          ? "Yoqing — narx taxminiy yoki so'rov bo'yicha degan belgi qo'yiladi."
                          : "Включите, если цена ориентировочная и требует уточнения у администратора.")}
                  </p>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    {t.badge}
                  </label>
                  <CustomSelect
                    value={badge}
                    onChange={(val) => setBadge(val)}
                    options={[
                      { value: "", label: lang === "uz" ? "Belgisiz" : "Без бейджа" },
                      { value: "Хит", label: lang === "uz" ? "Ommabop" : "Хит продаж", icon: "🔥" },
                      { value: "Новинка", label: lang === "uz" ? "Yangi" : "Новинка", icon: "✨" },
                      { value: "Скидка", label: lang === "uz" ? "Aksiya / Chegirma" : "Акция / Скидка", icon: "🏷️" },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    {lang === "uz" ? "Reyting (1-5)" : "Рейтинг (1-5)"}
                  </label>
                  <CustomSelect
                    value={rating}
                    onChange={(val) => setRating(val)}
                    options={[
                      { value: 5, label: "★★★★★ (5.0)" },
                      { value: 4, label: "★★★★☆ (4.0)" },
                      { value: 3, label: "★★★☆☆ (3.0)" },
                    ]}
                  />
                </div>
              </div>

              {/* Availability & Stock Status Section */}
              <div className="p-4 bg-gray-50/90 rounded-2xl border border-gray-200/90 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-gray-900 flex items-center gap-1.5">
                      <span>📦</span>
                      <span>{t.stockStatusLabel || (lang === "uz" ? "Tovarning mavjudlik holati" : "Статус наличия товара")}</span>
                    </label>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {t.stockStatusDesc || (lang === "uz"
                        ? "Mavjudlik holatini tanlang yoki tovar bo'yicha «Под вопросом» rejimini yoqing"
                        : "Укажите наличие или включите режим «Под вопросом» в зависимости от товара")}
                    </p>
                  </div>

                  {/* Toggle button for 'Под вопросом' */}
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100/80 transition-all shadow-2xs">
                    <input
                      type="checkbox"
                      checked={stockStatus === "on_question"}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setStockStatus("on_question");
                        } else {
                          setStockStatus(inStock ? "in_stock" : "out_of_stock");
                        }
                      }}
                      className="w-4 h-4 text-amber-600 rounded border-amber-300 focus:ring-amber-500 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-amber-900 flex items-center gap-1">
                      <span>❓</span>
                      <span>{t.questionToggleLabel || (lang === "uz" ? "Holat «Под вопросом»" : "Наличие «Под вопросом»")}</span>
                    </span>
                  </label>
                </div>

                {/* 3 Status Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  {/* Button 1: В наличии */}
                  <button
                    type="button"
                    onClick={() => {
                      setStockStatus("in_stock");
                      setInStock(true);
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      stockStatus === "in_stock"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-200"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${stockStatus === "in_stock" ? "bg-white" : "bg-emerald-500"}`} />
                    <span>{(t as any).inStockBadge || (lang === "uz" ? "Mavjud" : "В наличии")}</span>
                  </button>

                  {/* Button 2: Под вопросом */}
                  <button
                    type="button"
                    onClick={() => {
                      setStockStatus("on_question");
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      stockStatus === "on_question"
                        ? "bg-amber-500 text-white border-amber-600 shadow-sm ring-2 ring-amber-200"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-amber-50/50"
                    }`}
                  >
                    <span>❓</span>
                    <span>{(t as any).onQuestionLabel || (lang === "uz" ? "Под вопросом" : "Под вопросом")}</span>
                  </button>

                  {/* Button 3: Нет в наличии */}
                  <button
                    type="button"
                    onClick={() => {
                      setStockStatus("out_of_stock");
                      setInStock(false);
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      stockStatus === "out_of_stock"
                        ? "bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-200"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${stockStatus === "out_of_stock" ? "bg-white" : "bg-rose-500"}`} />
                    <span>{(t as any).outOfStockBadge || (t as any).outOfStockLabel || (lang === "uz" ? "Mavjud emas" : "Нет в наличии")}</span>
                  </button>
                </div>

                {/* Status description banner */}
                <div className={`text-[11px] px-3 py-2 rounded-xl flex items-center gap-2 ${
                  stockStatus === "in_stock"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-100"
                    : stockStatus === "on_question"
                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                    : "bg-gray-100 text-gray-600 border border-gray-200"
                }`}>
                  <span className="text-sm">
                    {stockStatus === "in_stock" ? "✅" : stockStatus === "on_question" ? "⚠️" : "⛔"}
                  </span>
                  <span>
                    {stockStatus === "in_stock" && (lang === "uz" ? "Tovar saytda «В наличии» yashil belgisi bilan chiqadi va savatga qo'shiladi." : "Товар отображается с зелёным бейджем «В наличии» и доступен для заказа.")}
                    {stockStatus === "on_question" && (lang === "uz" ? "Tovar sariq «Под вопросом» belgisi bilan chiqadi, xaridorga Telegram orqali aniqlash taklif etiladi." : "Товар отображается с бейджем «Под вопросом», на карточке появляется кнопка «Уточнить» с прямым переходом в Telegram.")}
                    {stockStatus === "out_of_stock" && (lang === "uz" ? "Tovar «Нет в наличии» belgisi bilan chiqadi, savatga qo'shish o'chiriladi." : "Товар отображается со статусом «Нет в наличии», заказ временно недоступен.")}
                  </span>
                </div>
              </div>

              {/* Sizes / Variations Section */}
              <div className="p-4 bg-gray-50/80 rounded-2xl border border-gray-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">📏</span>
                    <div>
                      <div className="text-xs font-bold text-gray-800">
                        {lang === "uz" ? "O'lchamli tovar (variatsiyalar)" : "Товар с размерами (вариации)"}
                      </div>
                      <div className="text-[11px] text-gray-500">
                        {lang === "uz"
                          ? "Masalan: burg'ular (sverlo), disklar, kiyimlar va boshqalar uchun"
                          : "Например: для свёрл, дисков, коронок, крепежа, одежды и т.д."}
                      </div>
                    </div>
                  </div>

                  {/* Toggle Switch */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hasSizes}
                    onClick={() => setHasSizes(!hasSizes)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      hasSizes ? "bg-red-600" : "bg-gray-300"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        hasSizes ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {hasSizes && (
                  <div className="pt-2 border-t border-gray-200 space-y-3 animate-fadeIn">
                    {/* Input to add size */}
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_120px_auto] items-center gap-2">
                      <input
                        type="text"
                        value={newSizeInput}
                        onChange={(e) => setNewSizeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddSize();
                          }
                        }}
                        placeholder={
                          lang === "uz"
                            ? "O'lcham kiriting (masalan: 6mm, 8mm, 10mm yoki M6, M8)..."
                            : "Введите размер (напр: 4mm, 6mm, 8mm, 10mm, 125mm, M6)..."
                        }
                        className="flex-1 text-xs px-3 py-2 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={newSizePrice}
                        onChange={(e) => setNewSizePrice(e.target.value.replace(/[^\d.,\s]/g, ""))}
                        placeholder={lang === "uz" ? "Narx" : "Цена"}
                        className="text-xs px-3 py-2 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                      />
                      <select
                        value={newSizeCurrency}
                        onChange={(e) => setNewSizeCurrency(e.target.value as "UZS" | "USD")}
                        className="text-xs px-3 py-2 bg-white border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                      >
                        <option value="UZS">UZS ({lang === "uz" ? "so'm" : "сум"})</option>
                        <option value="USD">USD ($)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleAddSize()}
                        disabled={!newSizeInput.trim() || !newSizePrice.trim()}
                        className="px-3.5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer shrink-0 shadow-xs"
                      >
                        + {lang === "uz" ? "Qo'shish" : "Добавить"}
                      </button>
                    </div>

                    {/* Quick Presets */}
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-gray-500">
                      <span className="font-semibold text-gray-600">{lang === "uz" ? "Tezkor namunalar:" : "Быстрые шаблоны:"}</span>
                      <button
                        type="button"
                        onClick={() => ["3mm", "4mm", "5mm", "6mm", "8mm", "10mm", "12mm"].forEach((s) => handleAddSize(s))}
                        className="px-2 py-0.5 bg-white border border-gray-200 hover:border-red-400 hover:text-red-600 rounded-md text-[10px] font-medium transition-colors cursor-pointer"
                      >
                        🔩 {lang === "uz" ? "Burg'ular (3-12mm)" : "Свёрла (3-12mm)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => ["115mm", "125mm", "150mm", "180mm", "230mm"].forEach((s) => handleAddSize(s))}
                        className="px-2 py-0.5 bg-white border border-gray-200 hover:border-red-400 hover:text-red-600 rounded-md text-[10px] font-medium transition-colors cursor-pointer"
                      >
                        💿 {lang === "uz" ? "Disklar (115-230mm)" : "Диски (115-230mm)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => ["M4", "M5", "M6", "M8", "M10", "M12"].forEach((s) => handleAddSize(s))}
                        className="px-2 py-0.5 bg-white border border-gray-200 hover:border-red-400 hover:text-red-600 rounded-md text-[10px] font-medium transition-colors cursor-pointer"
                      >
                        ⚙️ {lang === "uz" ? "Rezbalar (M4-M12)" : "Резьба (M4-M12)"}
                      </button>
                    </div>

                    {/* Tags List */}
                    {sizes.length > 0 ? (
                      <div className="space-y-2 pt-1">
                        {sizes.map((size, idx) => {
                          const sizeCurrency = size.currency || "UZS";
                          const currentVal = size.displayPrice !== undefined
                            ? size.displayPrice
                            : sizeCurrency === "USD"
                              ? (size.originalPrice !== undefined
                                  ? String(size.originalPrice)
                                  : (usdRate > 0 ? (size.price / usdRate).toFixed(2) : ""))
                              : (size.price > 0 ? String(size.price) : "");
                          const convertedHint = sizeCurrency === "USD"
                            ? `≈ ${size.price.toLocaleString("ru-RU")} сум`
                            : usdRate > 0 ? `≈ $${(size.price / usdRate).toFixed(2)}` : "";
                          return (
                            <div
                              key={idx}
                              className="flex items-center gap-2 bg-white border border-red-200 rounded-xl px-2.5 py-2 text-xs shadow-2xs flex-wrap sm:flex-nowrap"
                            >
                              <input
                                type="text"
                                value={size.name}
                                onChange={(e) => handleUpdateSize(idx, { name: e.target.value })}
                                className="flex-1 min-w-[80px] bg-transparent text-red-700 font-bold outline-none"
                                placeholder={lang === "uz" ? "O'lcham" : "Размер"}
                              />
                              <div className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 shrink-0">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={currentVal}
                                  onChange={(e) => {
                                    const cleaned = e.target.value.replace(/[^\d.,]/g, "").replace(",", ".");
                                    handleUpdateSize(idx, { displayPrice: cleaned });
                                  }}
                                  className="w-20 bg-transparent text-right font-bold text-gray-800 outline-none"
                                  placeholder={sizeCurrency === "USD" ? "0.00" : "0"}
                                />
                                <select
                                  value={sizeCurrency}
                                  onChange={(e) => handleUpdateSize(idx, { currency: e.target.value as "UZS" | "USD" })}
                                  className="text-[10px] font-bold text-gray-500 bg-transparent outline-none cursor-pointer border-l border-gray-200 pl-1 ml-1"
                                >
                                  <option value="UZS">UZS</option>
                                  <option value="USD">USD</option>
                                </select>
                              </div>
                              {convertedHint && (
                                <span className="text-[10px] text-gray-400 font-medium whitespace-nowrap shrink-0">{convertedHint}</span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveSize(idx)}
                                className="text-gray-400 hover:text-red-600 cursor-pointer font-bold text-lg leading-none px-1 shrink-0"
                                title={lang === "uz" ? "O'chirish" : "Удалить"}
                              >
                                ×
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200">
                        ⚠️ {lang === "uz" ? "Hozircha o'lchamlar kiritilmagan. Yuqoridagi maydondan o'lcham qo'shing." : "Размеры пока не добавлены. Введите размер в поле выше или выберите шаблон."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Media & Description */}
          {activeTab === "media" && (
            <div className="space-y-6">
              {/* Image Upload & Management Box */}
              <div className="bg-gray-50 p-4 sm:p-5 rounded-2xl border border-gray-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="font-bold text-gray-900 text-sm flex items-center gap-2">
                    <span className="text-base">📸</span> {lang === "uz" ? `Mahsulot rasmlari (${imagesList.length} ta)` : `Фотографии товара (${imagesList.length} шт.)`}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100/80 px-2.5 py-0.5 rounded-md border border-emerald-200">
                      {lang === "uz" ? "Faqat fayllar (PNG, JPG, WEBP)" : "Только файлы (PNG, JPG, WEBP)"}
                    </span>
                    <span className="text-[11px] font-bold text-amber-800 bg-amber-100/80 px-2.5 py-0.5 rounded-md border border-amber-200">
                      {lang === "uz" ? "Tavsiya: 800 × 800 px (1:1)" : "Рекомендуется: 800 × 800 px (1:1)"}
                    </span>
                  </div>
                </div>

                {/* Important notice: photos optional & first photo is cover */}
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 text-blue-950 p-3 sm:p-3.5 rounded-xl text-xs space-y-1">
                  <div className="flex items-center gap-2 font-bold text-blue-900">
                    <span>💡</span>
                    <span>{lang === "uz" ? "Fotosuratlar ixtiyoriy (keyinroq qo'shish mumkin):" : "Фотографии необязательны (можно добавить позже):"}</span>
                  </div>
                  <ul className="text-[11px] text-blue-900/90 pl-5 list-disc space-y-0.5">
                    <li>
                      <strong>{lang === "uz" ? "Fotosuratsiz saqlash" : "Сохранение без фото"}</strong>: {lang === "uz" ? "agar hozir rasm yuklamasangiz, saytda tovar chiroyli vaqtinchalik muqova bilan ko'rinadi." : "если сейчас нет фото, на сайте автоматически отобразится аккуратная фирменная заглушка."}
                    </li>
                    <li>
                      <strong>{lang === "uz" ? "Ro'yxatdagi birinchi rasm — bu mahsulot muqovasi" : "Первое фото в списке — это обложка товара"}</strong>, {lang === "uz" ? "u katalog va kartochkalarda ko'rinadi." : "которая отображается в каталоге и на карточках."}
                    </li>
                    <li>
                      {lang === "uz"
                        ? "Siz birdaniga bir nechta rasmni yuklashingiz va «Muqova qilish» tugmasi bilan istalgan rasmni asosiy muqova qilishingiz mumkin."
                        : "Вы можете загрузить сразу несколько фото одновременно, а также назначить любое фото обложкой кнопкой «Сделать обложкой»."}
                    </li>
                  </ul>
                </div>

                {/* Hidden Multi-file input */}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleUploadFiles}
                  multiple
                  accept="image/*,image/png,image/jpeg,image/jpg,image/webp,image/gif,image/svg+xml,image/avif"
                  className="hidden"
                />

                {/* Drag-and-drop / Upload Zone */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => !uploadingImages && fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-2.5 ${
                    isDragging
                      ? "border-red-500 bg-red-50/70 scale-[0.99]"
                      : "border-gray-300 hover:border-red-500 bg-white hover:bg-red-50/20"
                  }`}
                >
                  {uploadingImages ? (
                    <div className="flex flex-col items-center gap-2 py-3">
                      <span className="w-7 h-7 border-3 border-red-600 border-t-transparent rounded-full animate-spin" />
                      <span className="font-bold text-gray-700 text-xs sm:text-sm">
                        {lang === "uz" ? "Rasmlar yuklanmoqda..." : "Загрузка фотографий в галерею..."}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center text-2xl shadow-2xs">
                        📁
                      </div>
                      <div>
                        <p className="font-bold text-gray-900 text-xs sm:text-sm">
                          {lang === "uz" ? "Fayllarni tanlash uchun bosing yoki bu yerga sudrab tashlang" : "Нажмите для выбора файлов или перетащите их сюда"}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {lang === "uz" ? "Birdaniga bir nechta faylni tanlashingiz mumkin (JPG, PNG, WEBP, GIF, SVG)" : "Можно выделить сразу несколько файлов (JPG, PNG, WEBP, GIF, SVG)"}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="mt-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs transition-colors shadow-xs inline-flex items-center gap-1.5 pointer-events-none"
                      >
                        <span>+ {lang === "uz" ? "Qurilmadan rasm tanlash" : "Выбрать фото на устройстве"}</span>
                      </button>
                    </>
                  )}
                </div>

                {/* Gallery of Uploaded Images */}
                <div className="border-t border-gray-200 pt-3">
                  <div className="flex items-center justify-between mb-3">
                    <div className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <span>🖼️</span> {lang === "uz" ? `Yuklangan rasmlar galereyasi (${imagesList.length}):` : `Галерея загруженных фото (${imagesList.length}):`}
                    </div>
                    {imagesList.length > 0 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadingImages}
                          className="text-[11px] font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          + {lang === "uz" ? "Yana rasm qo'shish" : "Добавить еще фото"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(lang === "uz" ? "Barcha qo'shilgan rasmlarni o'chirasizmi?" : "Удалить все добавленные фото?")) {
                              setImagesList([]);
                            }
                          }}
                          className="text-[11px] text-gray-400 hover:text-red-600 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          {lang === "uz" ? "Tozalash" : "Очистить"}
                        </button>
                      </div>
                    )}
                  </div>

                  {imagesList.length === 0 ? (
                    <div className="p-6 sm:p-8 text-center text-xs text-gray-500 bg-white rounded-2xl border border-dashed border-gray-300 flex flex-col items-center justify-center gap-2">
                      <span className="text-3xl">📦</span>
                      <p className="font-semibold text-gray-700">
                        {lang === "uz" ? "Rasmlar hali tanlanmagan (ixtiyoriy)" : "Фотографии пока не выбраны (необязательно)"}
                      </p>
                      <p className="text-[11px] text-gray-400 max-w-sm">
                        {lang === "uz"
                          ? "Yuklash uchun yuqoridagi maydonni bosing yoki hozir saqlab, rasmlarni keyinroq qo'shing."
                          : "Нажмите на блок выше, чтобы загрузить фото, или сохраните товар сейчас и добавьте фото позже."}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {imagesList.map((imgUrl, idx) => {
                        const isPrimary = idx === 0;
                        return (
                          <div
                            key={idx}
                            className={`relative bg-white rounded-2xl border p-2 flex flex-col items-center gap-2 group transition-all ${
                              isPrimary
                                ? "border-red-600 shadow-sm ring-2 ring-red-500/30"
                                : "border-gray-200 hover:border-gray-300"
                            }`}
                          >
                            {/* Primary or Secondary Badge */}
                            <div className="w-full flex items-center justify-between text-[10px]">
                              {isPrimary ? (
                                <span className="bg-red-600 text-white font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shadow-2xs">
                                  ⭐ {t.cover}
                                </span>
                              ) : (
                                <span className="text-gray-400 font-semibold px-1">
                                  {lang === "uz" ? `Rasm #${idx + 1}` : `Фото #${idx + 1}`}
                                </span>
                              )}

                              <div className="flex items-center gap-0.5">
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleMoveImage(idx, idx - 1)}
                                    className="w-5 h-5 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-[10px] transition-colors cursor-pointer"
                                    title={lang === "uz" ? "Chapga surish" : "Переместить влево"}
                                  >
                                    ←
                                  </button>
                                )}
                                {idx < imagesList.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleMoveImage(idx, idx + 1)}
                                    className="w-5 h-5 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-[10px] transition-colors cursor-pointer"
                                    title={lang === "uz" ? "O'ngga surish" : "Переместить вправо"}
                                  >
                                    →
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveImage(idx)}
                                  className="w-5 h-5 rounded-md bg-gray-100 hover:bg-red-100 text-gray-400 hover:text-red-600 flex items-center justify-center text-xs transition-colors cursor-pointer ml-0.5"
                                  title={t.removePhoto}
                                >
                                  ✕
                                </button>
                              </div>
                            </div>

                            {/* Thumbnail image */}
                            <div className="w-full h-28 rounded-xl overflow-hidden bg-gray-50 flex items-center justify-center border border-gray-100 p-1">
                              <img
                                src={imgUrl}
                                alt={`Фото ${idx + 1}`}
                                className="w-full h-full object-contain"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23f3f4f6'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%239ca3af'%3EОшибка фото%3C/text%3E%3C/svg%3E";
                                }}
                              />
                            </div>

                            {/* Set as Primary Button if not already primary */}
                            {!isPrimary ? (
                              <button
                                type="button"
                                onClick={() => handleSetMainImage(idx)}
                                className="w-full py-1.5 text-[11px] font-bold text-gray-700 hover:text-red-600 bg-gray-50 hover:bg-red-50 rounded-lg transition-colors border border-gray-200 hover:border-red-200 cursor-pointer flex items-center justify-center gap-1"
                              >
                                <span>⭐</span>
                                <span>{lang === "uz" ? "Muqova qilish" : "Сделать обложкой"}</span>
                              </button>
                            ) : (
                              <div className="w-full py-1 text-[10px] text-center font-bold text-red-600">
                                {lang === "uz" ? "Mahsulotning asosiy muqovasi" : "Главная обложка товара"}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Descriptions in RU and UZ */}
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-700">
                      {t.descRu}
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    placeholder={lang === "uz" ? "Mahsulotning rus tilidagi to'liq tavsifi..." : "Подробное описание назначения, комплектации и преимуществ инструмента..."}
                    value={descRu}
                    onChange={(e) => setDescRu(e.target.value)}
                    className="w-full text-sm px-3.5 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-700">
                      {t.descUz}
                    </label>
                    <button
                      type="button"
                      onClick={handleTranslateDesc}
                      disabled={translatingDesc || !descRu.trim()}
                      className="text-[11px] text-red-600 hover:text-red-700 font-bold cursor-pointer disabled:opacity-40"
                    >
                      {translatingDesc ? t.translating : t.translateToUz}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    placeholder={lang === "uz" ? "Mahsulotning o'zbek tilidagi to'liq tavsifi..." : "Описание товара на узбекском языке..."}
                    value={descUz}
                    onChange={(e) => setDescUz(e.target.value)}
                    className="w-full text-sm px-3.5 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Specs */}
          {activeTab === "specs" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    {lang === "uz" ? "Texnik xususiyatlar" : "Технические характеристики"}
                  </h3>
                  <p className="text-xs text-gray-400">
                    {lang === "uz"
                      ? "Asosiy parametrlarni kiriting (Quvvat, Aylanishlar, Vazn, Patron turi va h.k.)"
                      : "Добавьте ключевые параметры (Мощность, Обороты, Вес, Тип патрона и т.д.)"}
                  </p>
                </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddSpec}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  {t.addSpec}
                </button>
                {specsList.some((s) => s.key.trim() || s.value.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(
                        lang === "uz"
                          ? "Barcha xususiyatlarni o'chirishni xohlaysizmi?"
                          : "Удалить все характеристики?"
                      )) {
                        setSpecsList([{ key: "", value: "" }]);
                      }
                    }}
                    className="bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer border border-red-200"
                  >
                    {lang === "uz" ? "Barchasini o'chirish" : "Удалить все"}
                  </button>
                )}
              </div>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {specsList.map((spec, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={t.specName}
                      value={spec.key}
                      onChange={(e) => handleSpecChange(idx, "key", e.target.value)}
                      className="flex-1 text-sm px-3 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                    />
                    <input
                      type="text"
                      placeholder={t.specValue}
                      value={spec.value}
                      onChange={(e) => handleSpecChange(idx, "value", e.target.value)}
                      className="flex-1 text-sm px-3 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveSpec(idx)}
                      className="w-8 h-8 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                      title={lang === "uz" ? "Qatorni o'chirish" : "Удалить строку"}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: SEO & URL */}
          {activeTab === "seo" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  URL Slug ({lang === "uz" ? "mahsulot sahifasi manzili" : "адрес страницы товара"})
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400 font-mono">
                    https://mini-mall.uz/product/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlug(e.target.value);
                      setSlugManuallyEdited(true);
                    }}
                    placeholder="makita-hp1630"
                    className="flex-1 text-sm font-mono px-3 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-red-500 bg-gray-50"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  {lang === "uz"
                    ? "Mahsulot nomidan avtomatik hosil qilinadi. Foydalanuvchilar ushbu URL orqali Google'da topishadi."
                    : "Генерируется автоматически из названия товара. Пользователи смогут находить этот товар в Google именно по этому URL."}
                </p>
              </div>

              {/* Google Search Snippet Preview */}
              <div className="border border-gray-200 rounded-2xl p-4 bg-white mt-4 shadow-xs">
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">
                  {lang === "uz" ? "Google natijalarida ko'rinish:" : "Предпросмотр сниппета в Google:"}
                </p>
                <div className="text-xs text-gray-600 mb-1 font-mono">
                  https://mini-mall.uz &gt; product &gt; {slug || "primer-tovara"}
                </div>
                <div className="text-blue-700 hover:underline text-base font-medium cursor-pointer line-clamp-1">
                  {(lang === "uz" && nameUz ? nameUz : name) || (lang === "uz" ? "Mahsulot nomi" : "Название товара")} — {lang === "uz" ? "Toshkentda sotib olish | Minimall" : "купить в Ташкенте | Minimall"}
                </div>
                <div className="text-gray-600 text-xs mt-1 line-clamp-2">
                  {(lang === "uz" && descUz ? descUz : descRu) ||
                    (lang === "uz"
                      ? "Toshkentda rasmiy kafolat va O'zbekiston bo'ylab tezkor yetkazib berish bilan professional asboblarni sotib oling."
                      : "Купить профессиональный инструмент в Ташкенте с официальной гарантией и оперативной доставкой по всему Узбекистану.")}
                </div>
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="border-t border-gray-100 pt-4 mt-6 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-gray-600 hover:bg-gray-100 text-sm font-semibold transition-colors cursor-pointer"
            >
              {t.cancelBtn}
            </button>
            <div className="flex gap-2">
              <button
                type="submit"
                className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white text-sm font-semibold px-6 py-2.5 rounded-xl transition-all shadow-md shadow-red-600/20 cursor-pointer"
              >
                {productToEdit ? (lang === "uz" ? "O'zgarishlarni saqlash" : "Сохранить изменения") : (lang === "uz" ? "Mahsulotni chiqarish" : "Опубликовать товар")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
