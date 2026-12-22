import React, { useEffect, useState } from 'react';

interface AssetIconProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const AssetIcon: React.FC<AssetIconProps> = ({
  src,
  fallbackSrc,
  alt,
  className = 'w-6 h-6 object-contain',
  fallback,
}) => {
  const [stage, setStage] = useState<'primary' | 'secondary' | 'failed'>('primary');

  useEffect(() => {
    setStage('primary');
  }, [src, fallbackSrc]);

  if (stage === 'failed' && fallback) {
    return <>{fallback}</>;
  }

  const activeSrc = stage === 'secondary' && fallbackSrc ? fallbackSrc : src;

  return (
    <img
      src={activeSrc}
      alt={alt}
      draggable={false}
      onError={() => {
        if (stage === 'primary' && fallbackSrc && fallbackSrc !== src) {
          setStage('secondary');
        } else {
          setStage('failed');
        }
      }}
      className={className}
    />
  );
};
