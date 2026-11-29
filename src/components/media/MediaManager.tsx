// File: src/components/media/MediaManager.tsx

import PhotoCard from "./PhotoCard";
import ImportedPhotos from "./ImportedPhotos";
import { slotsFor } from "@/lib/photoSlots";

type Props = {
  propertyId: number;
  category: string;
};

export default function MediaManager({
  propertyId,
  category,
}: Props) {

  const photos = slotsFor(category);

  return (
    <div className="bg-white border rounded-lg shadow p-6 mt-8">

      <h2 className="text-2xl font-semibold text-black mb-6">
        Property Media Manager
      </h2>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">

        {photos.map((photo) => (

          <PhotoCard
            key={photo}
            propertyId={propertyId}
            photoType={photo}
          />

        ))}

      </div>

      <ImportedPhotos propertyId={propertyId} slots={photos} />

    </div>
  );
}