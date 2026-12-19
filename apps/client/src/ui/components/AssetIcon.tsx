import React, { useState } from 'react';

interface AssetIconProps {
  src: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const AssetIcon: React.FC<AssetIconProps> = ({
  src,
  alt,
  className = 'w-6 h-6 object-contain',
  fallback,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed && fallback) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
