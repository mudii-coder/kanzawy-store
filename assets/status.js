/* حالات الطلب، ملف واحد يستخدمه المتجر وصفحة الطلبات عشان الكلام يبقى واحد */
window.KANZAWY_STATUS = {
  order: ["processing", "shipped", "delivered", "canceled"],
  labels: {
    processing: "محتاج يتسجل عند المورد",
    shipped: "اتسجل عند المورد واتشحن",
    delivered: "اتسلّم للعميل",
    canceled: "ملغي"
  }
};
