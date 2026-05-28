// BusDetailScreen.js — Detailed view for a specific active bus with Driver reviews & safety stats
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Animated,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS, SPACING, RADIUS, SHADOWS } from '../../constants/theme';
import {
  subscribeToVehicleLocations,
  getVehicleActiveTrip,
  getDriverReviews,
  createDriverReview,
  updateDriverReview,
} from '../../services/supabaseService';
import {
  calculateETA,
  formatETA,
  formatDistance,
  getDistance,
  getOrderedStops,
  getVehicleNextStopIndex,
  getEffectiveVehicleSpeed,
} from '../../utils/locationUtils';
import { getDriverSafetyBadge, renderMiniStars } from '../../utils/driverUtils';
import { useAuth } from '../../context/AuthContext';
import GradientButton from '../../components/GradientButton';

const BusDetailScreen = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { vehicle: initialVehicle, route: routeData } = route.params;

  // Active Vehicle State
  const [vehicle, setVehicle] = useState(initialVehicle);
  const [etaData, setEtaData] = useState([]);

  // Driver Details State
  const [driver, setDriver] = useState(initialVehicle.driver || null);
  const [driverStats, setDriverStats] = useState(initialVehicle.driver?.driver_rating_stats?.[0] || null);
  const [driverReviews, setDriverReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);

  // Review Form / Bottom Sheet Modal State
  const [rateModalVisible, setRateModalVisible] = useState(false);
  const [rating, setRating] = useState(0);
  const [reviewTextInput, setReviewTextInput] = useState('');
  const [submitSaving, setSubmitSaving] = useState(false);
  const [existingUserReview, setExistingUserReview] = useState(null);

  const [tagInputs, setTagInputs] = useState({
    smoothDriving: false,
    rashDriving: false,
    suddenBraking: false,
    overspeeding: false,
    politeBehavior: false,
    cleanBus: false,
  });

  const BEHAVIOR_TAGS = [
    { key: 'smoothDriving', label: 'Smooth Driving', positive: true },
    { key: 'rashDriving', label: 'Rash Driving', positive: false },
    { key: 'suddenBraking', label: 'Sudden Braking', positive: false },
    { key: 'overspeeding', label: 'Overspeeding', positive: false },
    { key: 'politeBehavior', label: 'Polite Behavior', positive: true },
    { key: 'cleanBus', label: 'Clean Bus', positive: true },
  ];

  // Smart ETA Stabilization refs
  const smoothedSpeedRef = useRef(null);
  const stopStartTimeRef = useRef(null);

  const [rowLayouts, setRowLayouts] = useState({});
  const busYAnim = useRef(new Animated.Value(0)).current;

  const direction =
    vehicle.direction === 'backward' ||
    vehicle.direction === 'backwards' ||
    vehicle.direction === 'reverse' ||
    vehicle.direction === 'return'
      ? 'backward'
      : 'onward';
  const orderedStops = React.useMemo(() => getOrderedStops(routeData.stops, direction), [routeData.stops, direction]);
  const sourceStop = orderedStops[0];
  const destStop = orderedStops[orderedStops.length - 1];

  const initialTime = vehicle.recordedAt ? new Date(vehicle.recordedAt).getTime() : Date.now();
  const [lastUpdateAt, setLastUpdateAt] = useState(initialTime);
  const [secondsAgo, setSecondsAgo] = useState(0);
  const [signalStatus, setSignalStatus] = useState('active');

  // --- Real-time driver stats loading ---
  const loadDriverData = async (driverId) => {
    setReviewsLoading(true);
    const { reviews, error } = await getDriverReviews(driverId);
    if (!error && reviews) {
      setDriverReviews(reviews);
      
      // Look for traveler's existing review for this specific trip
      if (user?.id) {
        const match = reviews.find(
          (r) => r.user_id === user.id && r.trip_id === (vehicle.tripId || initialVehicle.tripId)
        );
        if (match) {
          setExistingUserReview(match);
        }
      }
    }
    setReviewsLoading(false);
  };

  useEffect(() => {
    const fetchDriverDetails = async () => {
      // 1. If driver is not in the vehicle prop, fetch active trip details
      let currentDriver = driver;
      let currentDriverStats = driverStats;

      if (!currentDriver && vehicle.id) {
        const { trip, error } = await getVehicleActiveTrip(vehicle.id);
        if (!error && trip && trip.driver) {
          currentDriver = trip.driver;
          currentDriverStats = trip.driver.driver_rating_stats?.[0] || null;
          setDriver(currentDriver);
          setDriverStats(currentDriverStats);
        }
      }

      // 2. Fetch driver reviews
      if (currentDriver?.id) {
        loadDriverData(currentDriver.id);
      }
    };
    fetchDriverDetails();
  }, [vehicle.id, driver?.id]);

  // --- Vehicle Telemetry updates & location predictions ---
  useEffect(() => {
    let subscription = null;
    if (vehicle.id) {
      subscription = subscribeToVehicleLocations([vehicle.id], (newLoc) => {
        if (newLoc.vehicle_id === vehicle.id) {
          setVehicle((prev) => ({
            ...prev,
            speed: Number(newLoc.speed) || prev.speed,
            location: {
              latitude: Number(newLoc.latitude) || prev.location.latitude,
              longitude: Number(newLoc.longitude) || prev.location.longitude,
            },
            recordedAt: newLoc.recorded_at,
          }));
          setLastUpdateAt(Date.now());
          setSecondsAgo(0);
          setSignalStatus('active');
        }
      });
    }
    return () => {
      if (subscription) subscription.unsubscribe();
    };
  }, [vehicle.id]);

  useEffect(() => {
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastUpdateAt) / 1000);
      setSecondsAgo(elapsed);

      let newSignal = 'active';
      if (elapsed > 10 && elapsed <= 30) {
        newSignal = 'weak';
      } else if (elapsed > 30) {
        newSignal = 'offline';
      }
      setSignalStatus(newSignal);

      // Route-aware stops timeline prediction
      if (
        elapsed > 3 &&
        elapsed <= 30 &&
        vehicle.location?.latitude &&
        vehicle.location?.longitude &&
        orderedStops.length > 0
      ) {
        const speedMps = (vehicle.speed || 20) / 3.6;
        const confidence = Math.max(0, (30 - elapsed) / 27.0);
        const distToMoveKm = (speedMps * confidence * 1.0) / 1000.0;

        const nextStopIndex = getVehicleNextStopIndex(vehicle, orderedStops);
        if (nextStopIndex < orderedStops.length) {
          const nextStop = orderedStops[nextStopIndex];
          const dy = nextStop.latitude - vehicle.location.latitude;
          const dx = nextStop.longitude - vehicle.location.longitude;
          const distDeg = Math.sqrt(dx * dx + dy * dy);
          const moveDeg = distToMoveKm * 0.009; // Approximate degree step

          if (distDeg > 0) {
            let newLat = vehicle.location.latitude;
            let newLng = vehicle.location.longitude;

            if (distDeg > moveDeg) {
              const ratio = moveDeg / distDeg;
              newLat += dy * ratio;
              newLng += dx * ratio;
            } else {
              newLat = nextStop.latitude;
              newLng = nextStop.longitude;
            }

            setVehicle((prev) => ({
              ...prev,
              location: { latitude: newLat, longitude: newLng },
            }));
          }
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [lastUpdateAt, vehicle.location, vehicle.speed, orderedStops]);

  useEffect(() => {
    if (!vehicle.location?.latitude || !vehicle.location?.longitude || !orderedStops.length) return;

    const currentSpeed = vehicle.speed || 0;

    // 1. Determine smoothed speed
    const effectiveSpeed = getEffectiveVehicleSpeed(currentSpeed, smoothedSpeedRef.current);
    smoothedSpeedRef.current = effectiveSpeed;

    // 2. Track Stop Duration for Penalty Calculation
    let stopPenaltyMins = 0;
    if (currentSpeed < 3) {
      if (!stopStartTimeRef.current) {
        stopStartTimeRef.current = Date.now();
      }
      const elapsedMs = Date.now() - stopStartTimeRef.current;

      if (elapsedMs >= 45000 && elapsedMs < 120000) {
        stopPenaltyMins = ((elapsedMs - 45000) / 60000) * 0.8;
      } else if (elapsedMs >= 120000) {
        stopPenaltyMins = 1.0 + ((elapsedMs - 120000) / 60000);
      }
    } else {
      stopStartTimeRef.current = null;
    }

    const nextStopIndex = getVehicleNextStopIndex(vehicle, orderedStops);

    const newEtaData = [];
    let prevLat = vehicle.location.latitude;
    let prevLng = vehicle.location.longitude;
    let totalDistance = 0;
    let totalMins = 0;

    for (let i = 0; i < orderedStops.length; i++) {
      const stop = orderedStops[i];

      if (i < nextStopIndex) {
        newEtaData.push({ stopId: stop.id, passed: true });
      } else {
        const distKm = getDistance(prevLat, prevLng, stop.latitude, stop.longitude) || 0.5;

        // Live projection based on smoothed effective speed
        const liveTimeSegment = (distKm / effectiveSpeed) * 60;
        const historicalSegment = stop.avgTravelTimeMinutes || liveTimeSegment;

        let segmentFinalTime = 0;

        if (i === nextStopIndex) {
          const directDistToNext =
            getDistance(vehicle.location.latitude, vehicle.location.longitude, stop.latitude, stop.longitude) || distKm;

          const liveRemainingTime = (directDistToNext / effectiveSpeed) * 60;

          let distFraction = 1.0;
          if (stop.distanceFromPrevKm && stop.distanceFromPrevKm > 0) {
            distFraction = Math.min(1.0, directDistToNext / stop.distanceFromPrevKm);
          }

          const historicalRemainingTime = historicalSegment * distFraction;

          segmentFinalTime = liveRemainingTime * 0.6 + historicalRemainingTime * 0.4;
          segmentFinalTime += stopPenaltyMins;

          totalDistance = directDistToNext;
          totalMins = segmentFinalTime;
        } else {
          segmentFinalTime = liveTimeSegment * 0.6 + historicalSegment * 0.4;
          totalDistance += distKm;
          totalMins += segmentFinalTime;
        }

        prevLat = stop.latitude;
        prevLng = stop.longitude;

        newEtaData.push({
          stopId: stop.id,
          passed: false,
          isNext: i === nextStopIndex,
          distanceKm: totalDistance,
          durationMins: Math.max(0, totalMins),
        });
      }
    }
    setEtaData(newEtaData);
  }, [vehicle, orderedStops]);

  useEffect(() => {
    if (!vehicle.location?.latitude || !vehicle.location?.longitude || !orderedStops.length) return;

    const nextStopIndex = getVehicleNextStopIndex(vehicle, orderedStops);
    let targetY = 0;

    if (nextStopIndex <= 0) {
      targetY = rowLayouts[0] ?? 0;
    } else if (nextStopIndex >= orderedStops.length) {
      targetY = rowLayouts[orderedStops.length - 1] ?? 0;
    } else {
      const prevIdx = nextStopIndex - 1;
      const startY = rowLayouts[prevIdx] ?? 0;
      const endY = rowLayouts[nextStopIndex] ?? 0;

      const prevStop = orderedStops[prevIdx];
      const nextStop = orderedStops[nextStopIndex];

      const segmentDist =
        getDistance(prevStop.latitude, prevStop.longitude, nextStop.latitude, nextStop.longitude) || 0.5;
      const distToNext = getDistance(vehicle.location.latitude, vehicle.location.longitude, nextStop.latitude, nextStop.longitude) || 0;

      let progress = segmentDist > 0 ? (segmentDist - distToNext) / segmentDist : 0;
      progress = Math.max(0, Math.min(1, progress));

      targetY = startY + (endY - startY) * progress;
    }

    Animated.timing(busYAnim, {
      toValue: targetY,
      duration: 1500,
      useNativeDriver: true,
    }).start();
  }, [vehicle, orderedStops, rowLayouts]);

  // --- Reviews Rules Checks ---
  const isReviewEditable = (createdAt) => {
    const elapsed = Date.now() - new Date(createdAt).getTime();
    return elapsed < 24 * 60 * 60 * 1000;
  };

  const getEditableHoursRemaining = (createdAt) => {
    const remaining = 24 * 60 * 60 * 1000 - (Date.now() - new Date(createdAt).getTime());
    if (remaining <= 0) return 'Locked';
    const hours = Math.ceil(remaining / (60 * 60 * 1000));
    return `Editable for next ${hours} hour${hours !== 1 ? 's' : ''}`;
  };

  // --- Add/Edit Review Submit ---
  const handleRating = (value) => {
    setRating((prev) => (prev === value ? 0 : value));
  };

  const handleRateButtonPress = () => {
    if (existingUserReview) {
      if (isReviewEditable(existingUserReview.created_at)) {
        // Load existing review to edit
        setRating(existingUserReview.rating);
        setReviewTextInput(existingUserReview.review_text || '');
        setTagInputs({
          smoothDriving: existingUserReview.smooth_driving || false,
          rashDriving: existingUserReview.rash_driving || false,
          suddenBraking: existingUserReview.sudden_braking || false,
          overspeeding: existingUserReview.overspeeding || false,
          politeBehavior: existingUserReview.polite_behavior || false,
          cleanBus: existingUserReview.clean_bus || false,
        });
        setRateModalVisible(true);
      } else {
        Alert.alert('Review Locked', 'Reviews can only be edited within 24 hours of submission.');
      }
    } else {
      // Clean slate for new review (By default, 0 stars selected)
      setRating(0);
      setReviewTextInput('');
      setTagInputs({
        smoothDriving: false,
        rashDriving: false,
        suddenBraking: false,
        overspeeding: false,
        politeBehavior: false,
        cleanBus: false,
      });
      setRateModalVisible(true);
    }
  };

  const toggleTagInput = (key) => {
    setTagInputs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const submitReview = async () => {
    if (!user?.id || !driver?.id) {
      Alert.alert('Authentication Required', 'Please sign in to rate the driver.');
      return;
    }

    if (rating === 0) {
      Alert.alert('Rating Required', 'Please select at least 1 star to rate the driver.');
      return;
    }
    
    setSubmitSaving(true);
    const reviewData = {
      driverId: driver.id,
      userId: user.id,
      tripId: vehicle.tripId || initialVehicle.tripId,
      vehicleId: vehicle.id,
      rating: rating,
      reviewText: reviewTextInput,
      ...tagInputs,
    };

    let result;
    if (existingUserReview) {
      result = await updateDriverReview(existingUserReview.id, reviewData);
    } else {
      result = await createDriverReview(reviewData);
    }

    setSubmitSaving(false);
    if (!result.error) {
      Alert.alert('Success', 'Thank you for your rating!');
      setRateModalVisible(false);
      
      // Reload stats and reviews instantly (Optimistic reload UI refresh)
      loadDriverData(driver.id);
      
      // Dynamically recalculate local stats for instantaneous display
      const updatedTotalReviews = (driverStats?.total_reviews || 0) + (existingUserReview ? 0 : 1);
      const prevSum = (driverStats?.average_rating || 0) * (driverStats?.total_reviews || 0);
      const newSum = prevSum - (existingUserReview ? existingUserReview.rating : 0) + rating;
      const updatedAvg = updatedTotalReviews > 0 ? (newSum / updatedTotalReviews) : rating;

      setDriverStats((prev) => ({
        ...prev,
        total_reviews: updatedTotalReviews,
        average_rating: updatedAvg,
        safety_score: Math.max(50, Math.min(100, (prev?.safety_score || 100) + (rating >= 4 ? 2 : -5))),
      }));
    } else {
      Alert.alert('Error', result.error.message || 'Unable to submit review.');
    }
  };

  // --- Stats calculations for visuals ---
  const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let positiveCount = 0;
  let negativeCount = 0;

  driverReviews.forEach((r) => {
    if (starCounts[r.rating] !== undefined) {
      starCounts[r.rating]++;
    }
    if (r.smooth_driving) positiveCount++;
    if (r.polite_behavior) positiveCount++;
    if (r.clean_bus) positiveCount++;

    if (r.rash_driving) negativeCount++;
    if (r.sudden_braking) negativeCount++;
    if (r.overspeeding) negativeCount++;
  });

  const totalTags = positiveCount + negativeCount;
  const positivePercent = totalTags > 0 ? Math.round((positiveCount / totalTags) * 100) : 100;
  const negativePercent = totalTags > 0 ? Math.round((negativeCount / totalTags) * 100) : 0;
  const maxStarCount = Math.max(...Object.values(starCounts), 1);

  const activeDriverStats = driverStats || {
    average_rating: 0,
    total_reviews: 0,
    safety_score: 100,
  };
  const safetyBadge = getDriverSafetyBadge(activeDriverStats);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + SPACING.sm }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={COLORS.text} />
        </TouchableOpacity>
        <View style={styles.headerTitles}>
          <Text style={styles.headerSubtitle}>Live Tracking</Text>
          <Text style={styles.headerTitle}>Bus {vehicle.number}</Text>
        </View>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Driver Header Ratings Card */}
        {driver ? (
          <View style={styles.driverHeaderCard}>
            <View style={styles.driverMainRow}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarLetter}>{(driver.name || 'D').charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.driverInfoText}>
                <Text style={styles.driverTitle}>Assigned Driver</Text>
                <Text style={styles.driverNameText}>{driver.name}</Text>
                <View style={styles.headerRatingRow}>
                  {renderMiniStars(activeDriverStats.average_rating, 14)}
                  <Text style={styles.headerRatingVal}>
                    {Number(activeDriverStats.average_rating || 0).toFixed(1)} ({activeDriverStats.total_reviews} reviews)
                  </Text>
                </View>
              </View>
              <View style={[styles.safetyHeaderBadge, { backgroundColor: safetyBadge.glowColor, borderColor: safetyBadge.color }]}>
                <Ionicons name={safetyBadge.icon} size={14} color={safetyBadge.color} />
                <Text style={[styles.safetyHeaderBadgeText, { color: safetyBadge.color }]}>{safetyBadge.text}</Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* Bus Info Card */}
        <View style={styles.infoCard}>
          {signalStatus === 'weak' && (
            <View style={styles.weakSignalBanner}>
              <MaterialCommunityIcons name="wifi-strength-1-alert" size={16} color="#F97316" />
              <Text style={styles.weakSignalBannerText}>Weak Signal - Predicting live movement...</Text>
            </View>
          )}
          {signalStatus === 'offline' && (
            <View style={styles.offlineBanner}>
              <MaterialCommunityIcons name="wifi-strength-off" size={16} color="#6B7280" />
              <Text style={styles.offlineBannerText}>Offline - Displaying last known location</Text>
            </View>
          )}

          <View style={styles.directionRow}>
            <Ionicons name="compass" size={20} color={COLORS.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.directionLabel} numberOfLines={1}>Towards {destStop?.name}</Text>
              <Text style={styles.directionRoute} numberOfLines={1}>
                {sourceStop?.name} <Ionicons name="arrow-forward" size={12} color={COLORS.textSecondary} /> {destStop?.name}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Status</Text>
              <View style={styles.statusBadgeRow}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: signalStatus === 'active' ? '#22C55E' : signalStatus === 'weak' ? '#F97316' : '#9CA3AF' },
                  ]}
                />
                <Text
                  style={[
                    styles.statValue,
                    { color: signalStatus === 'active' ? '#22C55E' : signalStatus === 'weak' ? '#F97316' : '#6B7280' },
                  ]}
                >
                  {signalStatus === 'active' ? 'Live' : signalStatus === 'weak' ? 'Weak' : 'Offline'}
                </Text>
              </View>
            </View>

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Speed</Text>
              <Text style={styles.statValue}>{Math.round(vehicle.speed)} km/h</Text>
            </View>

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Occupancy</Text>
              <Text style={styles.statValue}>{vehicle.capacity ? Math.round(65) : 0}%</Text>
            </View>

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Updated</Text>
              <Text style={styles.statValue}>{secondsAgo === 0 ? 'Just now' : `${secondsAgo}s ago`}</Text>
            </View>
          </View>
        </View>

        {/* Timeline */}
        <View style={styles.timelineCard}>
          <Text style={styles.sectionTitle}>Journey Timeline</Text>

          <View style={styles.timelineWrapper}>
            <Animated.View
              style={[
                styles.liveBusIcon,
                {
                  position: 'absolute',
                  left: 10,
                  top: 0,
                  transform: [{ translateY: busYAnim }],
                  backgroundColor: signalStatus === 'active' ? '#38BDF8' : signalStatus === 'weak' ? '#F97316' : '#9CA3AF',
                  borderColor: signalStatus === 'active' ? COLORS.white : signalStatus === 'weak' ? '#FFEDD5' : '#F3F4F6',
                },
              ]}
            >
              <Text style={{ fontSize: 14 }}>🚌</Text>
            </Animated.View>

            {orderedStops.map((stop, index) => {
              const stopEta = etaData.find((e) => e.stopId === stop.id) || { passed: false };
              const isLast = index === orderedStops.length - 1;

              return (
                <View
                  key={stop.id || index}
                  style={styles.timelineRow}
                  onLayout={(e) => {
                    const { y } = e.nativeEvent.layout;
                    setRowLayouts((prev) => ({ ...prev, [index]: y }));
                  }}
                >
                  <View style={styles.timelineGraphic}>
                    <View
                      style={[
                        styles.timelineDot,
                        stopEta.passed && styles.timelineDotPassed,
                        stopEta.isNext && styles.timelineDotNext,
                      ]}
                    />
                    {!isLast && <View style={[styles.timelineLine, stopEta.passed && styles.timelineLinePassed]} />}
                  </View>

                  <View
                    style={[
                      styles.stopContent,
                      stopEta.passed && styles.stopContentPassed,
                      stopEta.isNext && styles.stopContentNext,
                    ]}
                  >
                    <View style={styles.stopNameRow}>
                      <Text
                        style={[
                          styles.stopName,
                          stopEta.passed && styles.stopNamePassed,
                          stopEta.isNext && styles.stopNameNext,
                        ]}
                      >
                        {stop.name}
                      </Text>

                      {!stopEta.passed && stopEta.durationMins !== undefined && (
                        <Text style={[styles.etaText, stopEta.isNext && styles.etaTextNext]}>
                          {formatETA(stopEta.durationMins)}
                        </Text>
                      )}
                      {stopEta.passed && <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />}
                    </View>

                    {!stopEta.passed && stopEta.distanceKm !== undefined && (
                      <Text style={styles.distanceText}>{formatDistance(stopEta.distanceKm)} away</Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* DRIVER REVIEWS & SAFETY SECTION */}
        {driver ? (
          <View style={styles.reviewsCard}>
            <View style={styles.reviewsTitleRow}>
              <Text style={styles.sectionTitle}>Driver Reviews & Safety</Text>
              
              <TouchableOpacity style={styles.rateBtn} onPress={handleRateButtonPress}>
                <Ionicons name="star" size={16} color="#FFF" style={{ marginRight: 6 }} />
                <Text style={styles.rateBtnText}>
                  {existingUserReview
                    ? isReviewEditable(existingUserReview.created_at)
                      ? 'Edit Review'
                      : 'Reviewed'
                    : 'Rate Driver'}
                </Text>
              </TouchableOpacity>
            </View>

            {existingUserReview && (
              <View style={styles.existingBadgeRow}>
                <Ionicons name="checkmark-done" size={14} color={COLORS.success} />
                <Text style={styles.existingBadgeText}>
                  You rated this trip • {getEditableHoursRemaining(existingUserReview.created_at)}
                </Text>
              </View>
            )}

            {/* SAFETY VISUALS */}
            <View style={styles.safetyVisualsContainer}>
              {/* Safety Score Progress Arc */}
              <View style={styles.safetyMetric}>
                <Text style={styles.visualLabel}>Safety Score</Text>
                <View style={styles.scoreOuter}>
                  <Text style={styles.scoreText}>{Math.round(activeDriverStats.safety_score)}%</Text>
                  <Text style={styles.scoreSub}>Excellent</Text>
                </View>
                <View style={styles.meterBarOuter}>
                  <LinearGradient
                    colors={['#22C55E', '#10B981']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.meterBarFill, { width: `${activeDriverStats.safety_score}%` }]}
                  />
                </View>
              </View>

              {/* Tag sentiment percentage */}
              <View style={styles.safetySentiment}>
                <Text style={styles.visualLabel}> traveler Feedback</Text>
                <View style={styles.sentimentSplitRow}>
                  <View style={styles.sentimentLabelCol}>
                    <Text style={[styles.sentimentValText, { color: '#4ADE80' }]}>{positivePercent}%</Text>
                    <Text style={styles.sentimentLabelText}>Positive</Text>
                  </View>
                  <View style={styles.sentimentLabelCol}>
                    <Text style={[styles.sentimentValText, { color: '#FCA5A5' }]}>{negativePercent}%</Text>
                    <Text style={styles.sentimentLabelText}>Negative</Text>
                  </View>
                </View>
                <View style={styles.sentimentBarRow}>
                  <View style={[styles.sentimentBarPos, { flex: positivePercent }]} />
                  <View style={[styles.sentimentBarNeg, { flex: negativePercent || 1 }]} />
                </View>
              </View>
            </View>

            {/* Star Distribution chart */}
            <View style={styles.distributionContainer}>
              <Text style={styles.visualLabel}>Rating Distribution</Text>
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = starCounts[stars] || 0;
                const ratio = driverReviews.length > 0 ? count / driverReviews.length : stars >= 4 ? 0.8 : 0.05; // Mock distribution if no reviews
                const widthPercent = Math.max(5, Math.round(ratio * 100));
                return (
                  <View key={stars} style={styles.distRow}>
                    <Text style={styles.distStarLabel}>{stars} ★</Text>
                    <View style={styles.distTrack}>
                      <View style={[styles.distFill, { width: `${widthPercent}%` }]} />
                    </View>
                    <Text style={styles.distCount}>{count}</Text>
                  </View>
                );
              })}
            </View>

            {/* Recent Reviews List */}
            <Text style={[styles.visualLabel, { marginTop: SPACING.lg, marginBottom: SPACING.md }]}>Recent Traveler Reviews</Text>

            {reviewsLoading ? (
              <ActivityIndicator size="small" color={COLORS.primary} style={{ marginVertical: SPACING.lg }} />
            ) : driverReviews.length === 0 ? (
              <View style={styles.emptyReviews}>
                <Ionicons name="chatbox-ellipses-outline" size={32} color={COLORS.textLight} />
                <Text style={styles.emptyReviewsText}>No comments written yet. Be the first to share your trip!</Text>
              </View>
            ) : (
              driverReviews.slice(0, 4).map((review) => {
                const glow =
                  review.rating >= 4
                    ? { borderColor: '#22C55E', glow: 'rgba(34, 197, 94, 0.05)' }
                    : review.rating === 3
                    ? { borderColor: '#F59E0B', glow: 'rgba(245, 158, 11, 0.05)' }
                    : { borderColor: '#EF4444', glow: 'rgba(239, 68, 68, 0.05)' };

                const formattedDate = new Date(review.created_at).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                });

                return (
                  <View key={review.id} style={[styles.reviewItemCard, { borderColor: glow.borderColor, backgroundColor: glow.glow }]}>
                    <View style={styles.reviewHeaderRow}>
                      <Text style={styles.reviewerName}>{review.reviewer?.name || 'Passenger'}</Text>
                      <Text style={styles.reviewDate}>{formattedDate}</Text>
                    </View>
                    <View style={styles.reviewStarsRow}>
                      {renderMiniStars(review.rating, 12)}
                    </View>
                    {review.review_text ? <Text style={styles.reviewContent}>"{review.review_text}"</Text> : null}
                    
                    {/* Display tags */}
                    <View style={styles.reviewTagsRow}>
                      {review.smooth_driving && <View style={[styles.smallChip, styles.posChip]}><Text style={styles.posChipText}>Smooth</Text></View>}
                      {review.polite_behavior && <View style={[styles.smallChip, styles.posChip]}><Text style={styles.posChipText}>Polite</Text></View>}
                      {review.clean_bus && <View style={[styles.smallChip, styles.posChip]}><Text style={styles.posChipText}>Clean</Text></View>}
                      {review.rash_driving && <View style={[styles.smallChip, styles.negChip]}><Text style={styles.negChipText}>Rash</Text></View>}
                      {review.sudden_braking && <View style={[styles.smallChip, styles.negChip]}><Text style={styles.negChipText}>Braking</Text></View>}
                      {review.overspeeding && <View style={[styles.smallChip, styles.negChip]}><Text style={styles.negChipText}>Overspeed</Text></View>}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* MODERN RATE DRIVER BOTTOM SHEET MODAL */}
      <Modal visible={rateModalVisible} transparent animationType="slide" onRequestClose={() => setRateModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom + SPACING.base, 32) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{existingUserReview ? 'Edit Driver Rating' : 'Rate Assigned Driver'}</Text>
              <TouchableOpacity onPress={() => setRateModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520 }}>
              <Text style={styles.sheetLabel}>Driver Name: {driver?.name}</Text>
              <View style={styles.divider} />

              <Text style={styles.sheetSectionTitle}>Select Star Rating</Text>
              <View style={styles.starSelectionRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity key={star} onPress={() => handleRating(star)} activeOpacity={0.7}>
                    <Ionicons
                      name={star <= rating ? 'star' : 'star-outline'}
                      size={42}
                      color={star <= rating ? '#F59E0B' : '#D1D5DB'}
                      style={{ marginHorizontal: 6 }}
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.sheetSectionTitle}>Behavior Tags (Neon Chips)</Text>
              <View style={styles.pillsContainer}>
                {BEHAVIOR_TAGS.map((tag) => {
                  const isSelected = tagInputs[tag.key];
                  return (
                    <TouchableOpacity
                      key={tag.key}
                      style={[
                        styles.pill,
                        {
                          borderColor: isSelected ? (tag.positive ? '#047857' : '#EF4444') : COLORS.border,
                          backgroundColor: isSelected
                            ? tag.positive
                              ? 'rgba(16,185,129,0.08)'
                              : 'rgba(239,68,68,0.08)'
                            : '#F8FAFC',
                        },
                      ]}
                      onPress={() => toggleTagInput(tag.key)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          { color: isSelected ? (tag.positive ? '#047857' : '#EF4444') : COLORS.textSecondary },
                        ]}
                      >
                        {tag.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.sheetSectionTitle}>Optional Review Comment</Text>
              <TextInput
                style={styles.sheetInput}
                multiline
                numberOfLines={3}
                value={reviewTextInput}
                onChangeText={setReviewTextInput}
                placeholder="Share your traveler driving experience..."
                placeholderTextColor="#6B7280"
              />

              <GradientButton
                title={existingUserReview ? 'Update Review' : 'Submit Review'}
                onPress={submitReview}
                loading={submitSaving}
                size="lg"
                style={{ marginTop: SPACING.lg }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.surface,
    ...SHADOWS.sm,
    zIndex: 10,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitles: { alignItems: 'center' },
  headerSubtitle: {
    fontSize: FONTS.sizes.xs - 1,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontWeight: '700',
  },
  headerTitle: { fontSize: FONTS.sizes.lg, color: COLORS.text, fontWeight: '800' },

  content: { flex: 1, padding: SPACING.md },

  // Driver Header Profile Card
  driverHeaderCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.base,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  driverMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primary + '15', // Soft blue avatar background
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    color: COLORS.primary, // Dark primary colored text
    fontWeight: '800',
    fontSize: FONTS.sizes.base,
  },
  driverInfoText: {
    flex: 1,
  },
  driverTitle: {
    fontSize: 10,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  driverNameText: {
    fontSize: FONTS.sizes.md,
    color: COLORS.text,
    fontWeight: '800',
    marginTop: 2,
  },
  headerRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  headerRatingVal: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginLeft: 6,
  },
  safetyHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
  },
  safetyHeaderBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },

  // Telemetry details
  infoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.md,
  },
  directionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  directionLabel: { fontSize: FONTS.sizes.md, fontWeight: '700', color: COLORS.text },
  directionRoute: { fontSize: FONTS.sizes.sm, color: COLORS.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.md },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statItem: { alignItems: 'center' },
  statLabel: {
    fontSize: FONTS.sizes.xs - 2,
    color: COLORS.textSecondary,
    marginBottom: 4,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  statValue: { fontSize: FONTS.sizes.sm, fontWeight: '700', color: COLORS.text },

  weakSignalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FFEDD5',
    paddingVertical: 8,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  weakSignalBannerText: {
    fontSize: FONTS.sizes.xs,
    fontWeight: '700',
    color: '#C2410C',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    paddingVertical: 8,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  offlineBannerText: {
    fontSize: FONTS.sizes.xs,
    fontWeight: '700',
    color: '#4B5563',
  },
  statusBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  // Timeline
  timelineCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.md,
  },
  sectionTitle: { fontSize: FONTS.sizes.base, fontWeight: '800', color: COLORS.text, marginBottom: SPACING.lg },

  timelineWrapper: { paddingLeft: 8 },
  timelineRow: { flexDirection: 'row', minHeight: 60 },
  timelineGraphic: { width: 30, alignItems: 'center' },
  timelineDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.border, zIndex: 2 },
  timelineDotPassed: { backgroundColor: COLORS.success },
  timelineDotNext: {
    backgroundColor: COLORS.primary,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: COLORS.primary + '33',
  },
  timelineLine: { width: 2, flex: 1, backgroundColor: COLORS.border, marginTop: -4, marginBottom: -4, zIndex: 1 },
  timelineLinePassed: { backgroundColor: COLORS.success },

  liveBusIcon: {
    position: 'absolute',
    top: 0,
    left: -11,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#38BDF8',
    borderWidth: 2,
    borderColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    ...SHADOWS.md,
  },

  stopContent: { flex: 1, paddingLeft: 12, paddingBottom: 24, marginTop: -4 },
  stopContentPassed: { opacity: 0.6 },
  stopContentNext: { opacity: 1 },

  stopNameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stopName: { fontSize: FONTS.sizes.md, color: COLORS.text, fontWeight: '500' },
  stopNamePassed: { textDecorationLine: 'line-through', color: COLORS.textSecondary },
  stopNameNext: { fontWeight: '800', color: COLORS.primary },

  etaText: { fontSize: FONTS.sizes.sm, fontWeight: '700', color: COLORS.text },
  etaTextNext: { color: COLORS.primary },
  distanceText: { fontSize: FONTS.sizes.xs, color: COLORS.textSecondary, marginTop: 4 },

  // --- DRIVER REVIEWS & SAFETY STYLING ---
  reviewsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    ...SHADOWS.md,
  },
  reviewsTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  rateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.secondary,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
    ...SHADOWS.sm,
  },
  rateBtnText: {
    color: COLORS.white,
    fontWeight: '800',
    fontSize: FONTS.sizes.xs,
  },
  existingBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.success + '10',
    borderColor: COLORS.success + '22',
    borderWidth: 1,
    padding: 8,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  existingBadgeText: {
    color: COLORS.success,
    fontSize: FONTS.sizes.xs,
    fontWeight: '700',
  },

  safetyVisualsContainer: {
    flexDirection: 'row',
    gap: SPACING.base,
    marginBottom: SPACING.md,
  },
  safetyMetric: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  visualLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: SPACING.xs,
  },
  scoreOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: '#047857', // Emerald green
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: SPACING.sm,
    backgroundColor: COLORS.white,
  },
  scoreText: {
    fontSize: FONTS.sizes.base,
    fontWeight: '800',
    color: COLORS.text,
  },
  scoreSub: {
    fontSize: 8,
    color: '#047857',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  meterBarOuter: {
    height: 6,
    backgroundColor: COLORS.border,
    borderRadius: 3,
    width: '90%',
    overflow: 'hidden',
  },
  meterBarFill: {
    height: '100%',
    borderRadius: 3,
  },

  safetySentiment: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sentimentSplitRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginVertical: SPACING.md,
  },
  sentimentLabelCol: {
    alignItems: 'center',
  },
  sentimentValText: {
    fontSize: FONTS.sizes.md,
    fontWeight: '800',
  },
  sentimentLabelText: {
    fontSize: 8,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  sentimentBarRow: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: COLORS.border,
  },
  sentimentBarPos: {
    backgroundColor: '#10B981', // Emerald
  },
  sentimentBarNeg: {
    backgroundColor: '#EF4444', // Soft Red
  },

  distributionContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.base,
  },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 3,
  },
  distStarLabel: {
    width: 32,
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '700',
  },
  distTrack: {
    flex: 1,
    height: 8,
    backgroundColor: COLORS.border,
    borderRadius: 4,
    overflow: 'hidden',
  },
  distFill: {
    height: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: 4,
  },
  distCount: {
    width: 24,
    color: COLORS.textSecondary,
    fontSize: 10,
    textAlign: 'right',
    fontWeight: '600',
  },

  emptyReviews: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
  },
  emptyReviewsText: {
    color: COLORS.textSecondary,
    fontSize: FONTS.sizes.xs,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },

  reviewItemCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    marginBottom: SPACING.sm,
  },
  reviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reviewerName: {
    fontSize: FONTS.sizes.xs,
    fontWeight: '700',
    color: COLORS.text,
  },
  reviewDate: {
    fontSize: 9,
    color: COLORS.textLight,
  },
  reviewStarsRow: {
    flexDirection: 'row',
    marginTop: 2,
  },
  reviewContent: {
    fontSize: FONTS.sizes.xs + 1,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    lineHeight: 16,
    marginTop: SPACING.xs,
  },
  reviewTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: SPACING.sm,
  },
  smallChip: {
    borderRadius: RADIUS.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
  },
  posChip: {
    backgroundColor: 'rgba(34,197,94,0.06)',
    borderColor: 'rgba(34,197,94,0.2)',
  },
  posChipText: {
    color: '#22C55E',
    fontSize: 8,
    fontWeight: '700',
  },
  negChip: {
    backgroundColor: 'rgba(239,68,68,0.06)',
    borderColor: 'rgba(239,68,68,0.2)',
  },
  negChipText: {
    color: '#EF4444',
    fontSize: 8,
    fontWeight: '700',
  },

  // Modal Overlay & Sheets Styling
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: SPACING.xl,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
    paddingBottom: SPACING.xs,
  },
  modalTitle: { fontSize: FONTS.sizes.lg, fontWeight: '800', color: COLORS.text },
  sheetLabel: { color: COLORS.textSecondary, fontSize: FONTS.sizes.xs, fontWeight: '700', marginVertical: SPACING.xs },
  sheetSectionTitle: { color: COLORS.text, fontSize: FONTS.sizes.xs + 1, fontWeight: '800', marginTop: SPACING.lg, marginBottom: SPACING.sm, textTransform: 'uppercase', letterSpacing: 0.5 },
  starSelectionRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: SPACING.sm,
  },
  pillsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillText: { fontSize: FONTS.sizes.xs - 1, fontWeight: '700' },
  sheetInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    color: COLORS.text,
    fontSize: FONTS.sizes.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    textAlignVertical: 'top',
    height: 80,
  },
});

export default BusDetailScreen;
