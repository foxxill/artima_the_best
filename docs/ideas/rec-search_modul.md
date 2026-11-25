Discovery/
├── core/                  # общее ядро
│   ├── embeddings/        # генерация векторов (текст, изображения)
│   ├── vector-store/      # абстракция хранилища (pgvector → Qdrant)
│   └── events/            # подписка на ProductUpdated, UserAction
├── search/                # фасад поиска
│   └── SearchService      # query → embedding → vector search + фильтры
├── recommendations/       # фасад рекомендаций
│   └── RecommendationService  # user history → vector → similar items
└── api/                   # контроллеры (могут быть раздельные)