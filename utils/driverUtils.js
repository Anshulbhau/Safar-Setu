// driverUtils.js — Reusable driver calculations and badge details
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const getDriverSafetyBadge = (stats) => {
  if (!stats || stats.total_reviews < 5) {
    return {
      text: 'Insufficient Reviews',
      color: '#4B5563', // Soft Dark Gray
      glowColor: 'rgba(107, 114, 128, 0.06)', // Pastel gray
      textColor: '#4B5563',
      icon: 'help-circle-outline'
    };
  }
  
  if (stats.rash_driving_count > 0 || stats.safety_score < 70) {
    return {
      text: 'Rash Driving Complaints',
      color: '#B91C1C', // Muted dark red
      glowColor: 'rgba(239, 68, 68, 0.06)', // Soft red tint
      textColor: '#B91C1C',
      icon: 'alert-circle-outline'
    };
  }
  
  if (stats.safety_score >= 85 || stats.average_rating >= 4.5) {
    return {
      text: 'Safe Driver',
      color: '#047857', // Emerald Green
      glowColor: 'rgba(16, 185, 129, 0.06)', // Soft green tint
      textColor: '#047857',
      icon: 'checkmark-circle-outline'
    };
  }
  
  return {
    text: 'Good Driver',
    color: '#B45309', // Soft dark amber
    glowColor: 'rgba(245, 158, 11, 0.06)', // Soft amber tint
    textColor: '#B45309',
    icon: 'star-outline'
  };
};

export const renderMiniStars = (rating, size = 12) => {
  const stars = [];
  const count = Math.round(Number(rating) || 5);
  for (let i = 1; i <= 5; i++) {
    stars.push(
      <Ionicons
        key={i}
        name={i <= count ? 'star' : 'star-outline'}
        size={size}
        color={i <= count ? '#F59E0B' : '#9CA3AF'}
        style={{ marginRight: 1 }}
      />
    );
  }
  return <View style={{ flexDirection: 'row', alignItems: 'center' }}>{stars}</View>;
};
